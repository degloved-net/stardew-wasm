const Backend = (function () {
  const Fault = class extends Error {
    constructor(Code, Message) {
      super(Message);
      this.Code = Code;
    }
  };

  const Quiet = function () {};

  const Hex = function (Bytes) {
    return Array.from(new Uint8Array(Bytes), function (Byte) {
      return Byte.toString(16).padStart(2, "0");
    }).join("");
  };

  const Decode = function (Text) {
    const Binary = atob(Text);
    const Bytes = new Uint8Array(Binary.length);
    for (let Index = 0; Index < Binary.length; Index++) Bytes[Index] = Binary.charCodeAt(Index);
    return Bytes;
  };

  const Parse = function (Text) {
    const Match = /^(\d{2})\.(\d{2})\.(\d+)$/.exec(String(Text));
    return Match ? [Number(Match[1]), Number(Match[2]), Number(Match[3])] : null;
  };

  const Compare = function (Left, Right) {
    const A = Parse(Left);
    const B = Parse(Right);
    for (let Index = 0; Index < 3; Index++) {
      if (A[Index] !== B[Index]) return A[Index] < B[Index] ? -1 : 1;
    }
    return 0;
  };

  const Malformed = function (What) {
    return new Fault("Format", What + " is malformed");
  };

  const Rejected = function (Response) {
    const Problem = new Fault("Status", "HTTP " + Response.status);
    Problem.Status = Response.status;
    return Problem;
  };

  const Classify = function (Causes) {
    if (!Causes.length) return "Silent";
    if (Causes.some(function (Item) { return Item.Code === "Signature"; })) return "Signature";
    if (Causes.some(function (Item) { return Item.Code === "Format"; })) return "Format";
    if (Causes.every(function (Item) { return Item.Code === "Status" && Item.Status === 404; })) return "Missing";
    if (Causes.some(function (Item) { return Item.Code === "Status" && (Item.Status === 403 || Item.Status === 429); })) return "Blocked";
    return "Silent";
  };

  const Safe = /^[A-Za-z0-9][A-Za-z0-9_.\/-]{0,200}$/;

  const Vet = function (Manifest, Settings) {
    const Valid =
      Manifest &&
      Manifest.Product === Settings.Product &&
      Parse(Manifest.Version) !== null &&
      Array.isArray(Manifest.Files) &&
      Manifest.Files.length > 0 &&
      Manifest.Files.length <= 2000 &&
      Manifest.Groups !== null &&
      typeof Manifest.Groups === "object" &&
      !Array.isArray(Manifest.Groups);
    if (!Valid) throw Malformed("The release manifest");
    const Names = new Set();
    for (const File of Manifest.Files) {
      const Good =
        File &&
        typeof File.Name === "string" &&
        Safe.test(File.Name) &&
        File.Name.indexOf("..") === -1 &&
        typeof File.Path === "string" &&
        Safe.test(File.Path) &&
        File.Path.indexOf("..") === -1 &&
        Number.isInteger(File.Size) &&
        File.Size > 0 &&
        File.Size <= Settings.Net.Limit &&
        typeof File.Sha256 === "string" &&
        /^[0-9a-f]{64}$/.test(File.Sha256) &&
        !Names.has(File.Name);
      if (!Good) throw Malformed("A release file entry");
      Names.add(File.Name);
    }
    for (const Group of Object.keys(Manifest.Groups)) {
      const Parts = Manifest.Groups[Group];
      const Good = Names.has(Group) === false && Array.isArray(Parts) && Parts.length > 0 && Parts.every(function (Part) { return Names.has(Part); });
      if (!Good) throw Malformed("A release group");
    }
    return Manifest;
  };

  const Database = function (Settings, Log) {
    const Say = Log || function () {};
    let Fallback = null;
    let Ready = false;

    const Open = function () {
      return new Promise(function (Resolve, Reject) {
        const Began = Date.now();
        const Timer = setTimeout(function () { Reject(new Error("storage did not open in 8000 ms")); }, 8000);
        const Opening = indexedDB.open(Settings.Store.Database, 1);
        Opening.onupgradeneeded = function () {
          Opening.result.createObjectStore(Settings.Store.Table);
        };
        Opening.onblocked = function () {
          Say("storage blocked");
        };
        Opening.onsuccess = function () {
          clearTimeout(Timer);
          if (!Ready) {
            Ready = true;
            Say("storage ready", Date.now() - Began);
          }
          Resolve(Opening.result);
        };
        Opening.onerror = function () {
          clearTimeout(Timer);
          Reject(Opening.error);
        };
      });
    };

    const Transact = async function (Mode, Work) {
      const Handle = await Open();
      return new Promise(function (Resolve, Reject) {
        const Transaction = Handle.transaction(Settings.Store.Table, Mode);
        const Result = Work(Transaction.objectStore(Settings.Store.Table));
        Transaction.oncomplete = function () {
          Handle.close();
          Resolve(Result && Result.result);
        };
        Transaction.onerror = Transaction.onabort = function () {
          Handle.close();
          Reject(Transaction.error);
        };
      });
    };

    const Guard = async function (Mode, Work, Spare) {
      if (!Fallback) {
        try {
          return await Transact(Mode, Work);
        } catch (Failure) {
          Fallback = new Map();
          Say("storage unavailable", Failure && Failure.message);
        }
      }
      return Spare(Fallback);
    };

    return {
      Get: function (Name) {
        return Guard("readonly", function (Store) { return Store.get(Name); }, function (Map_) { return Map_.get(Name); });
      },
      Put: function (Name, Value) {
        return Guard("readwrite", function (Store) { return Store.put(Value, Name); }, function (Map_) { Map_.set(Name, Value); });
      },
      Keys: function () {
        return Guard("readonly", function (Store) { return Store.getAllKeys(); }, function (Map_) { return Array.from(Map_.keys()); });
      },
      Delete: function (Name) {
        return Guard("readwrite", function (Store) { return Store.delete(Name); }, function (Map_) { Map_.delete(Name); });
      },
      Clear: function () {
        return Guard("readwrite", function (Store) { return Store.clear(); }, function (Map_) { Map_.clear(); });
      }
    };
  };

  const Create = function (Options) {
    const Settings = Options.Config;
    const Fetch = Options.Fetch;
    const Subtle = Options.Subtle;
    const Store = Options.Store;
    const Sleep = Options.Sleep;
    const Now = Options.Now;
    const Log = Options.Log || Quiet;
    const Report = Options.Report || Quiet;
    const Packed = Options.Baseline || function () { return null; };

    let Busy = false;
    let Target = "";
    let Favored = 0;

    const Phase = function (Name, Share) {
      const Span = Settings.Phases[Name];
      const Clamped = Math.min(1, Math.max(0, Share));
      Report({ Phase: Name, Fraction: Span[0] + (Span[1] - Span[0]) * Clamped, Version: Target, Updating: Busy });
    };

    const Locate = function (Source, Path, Bust) {
      const Filled = Source.Template
        .replace("{Repo}", function () { return Settings.Source.Repo; })
        .replace("{Ref}", function () { return Settings.Source.Branch; })
        .replace("{Path}", function () { return Path; });
      return Bust && Source.Bust ? Filled + "?t=" + Now() : Filled;
    };

    const Within = async function (Work, Limit, Controller) {
      const Pending = Promise.resolve(Work);
      Pending.catch(Quiet);
      let Timer = null;
      const Expired = new Promise(function (Resolve, Reject) {
        Timer = setTimeout(function () {
          Controller.abort();
          Reject(new Fault("Timeout", "No answer in " + Limit + " ms"));
        }, Limit);
      });
      try {
        return await Promise.race([Pending, Expired]);
      } finally {
        clearTimeout(Timer);
      }
    };

    const Backoff = function (Round) {
      return Sleep(Settings.Net.Backoff * Math.pow(2, Round - 1));
    };

    const Digest = async function (Bytes) {
      return Hex(await Subtle.digest("SHA-256", Bytes));
    };

    const Key = function (File) {
      return "Sha256:" + File.Sha256;
    };

    const Read = async function (Text) {
      const Envelope = JSON.parse(Text);
      if (typeof Envelope.Manifest !== "string" || typeof Envelope.Signature !== "string") throw Malformed("The release manifest");
      const Public = await Subtle.importKey("jwk", Settings.Source.Key, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
      const Signed = await Subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        Public,
        Decode(Envelope.Signature),
        new TextEncoder().encode(Envelope.Manifest)
      );
      if (!Signed) throw new Fault("Signature", "The release manifest signature is not valid");
      return { Manifest: Vet(JSON.parse(Envelope.Manifest), Settings), Envelope: Text };
    };

    const Find = async function (Rounds) {
      const Hosts = Settings.Source.Hosts;
      const Grace = Settings.Net.Grace === undefined ? 1200 : Settings.Net.Grace;
      const Causes = [];
      for (let Round = 0; Round < Rounds; Round++) {
        if (Round) await Backoff(Round);
        Phase("Check", Round / Rounds);
        const Answers = [];
        let Settle = null;
        const Done = new Promise(function (Resolve) { Settle = Resolve; });
        let Open = Hosts.length;
        let Timer = null;
        const Close = function () {
          Open--;
          if (Open === 0) Settle();
        };
        Hosts.forEach(function (Source, Order) {
          const Controller = new AbortController();
          (async function () {
            try {
              const Response = await Within(
                Fetch(Locate(Source, Settings.Source.Manifest, true), { cache: "no-store", signal: Controller.signal }),
                Settings.Net.Check,
                Controller
              );
              if (!Response.ok) throw Rejected(Response);
              const Text = await Within(Response.text(), Settings.Net.Check, Controller);
              const Found = await Read(Text);
              Log("manifest", Source.Name, Found.Manifest.Version);
              Answers.push({ Found: Found, Order: Order });
              if (Timer === null) Timer = setTimeout(Settle, Grace);
            } catch (Failure) {
              Causes.push({ Source: Source.Name, Code: Failure.Code || "Network", Status: Failure.Status || 0, Message: Failure.message });
              Log("manifest failed", Source.Name, Failure.Code || "", Failure.message);
            }
          })().then(Close, Close);
        });
        await Done;
        clearTimeout(Timer);
        if (Answers.length) {
          Answers.sort(function (Left, Right) {
            return Compare(Right.Found.Manifest.Version, Left.Found.Manifest.Version) || Left.Order - Right.Order;
          });
          return Answers[0].Found;
        }
      }
      const Gone = new Fault("Unreachable", "No source answered with a valid manifest");
      Gone.Causes = Causes;
      throw Gone;
    };

    const Pull = async function (Source, File, Buffer, Count) {
      const Controller = new AbortController();
      const Response = await Within(Fetch(Locate(Source, File.Path, false), { cache: "no-store", signal: Controller.signal }), Settings.Net.Connect, Controller);
      if (!Response.ok) throw Rejected(Response);
      const Reader = Response.body.getReader();
      let Offset = 0;
      try {
        for (;;) {
          const Step = await Within(Reader.read(), Settings.Net.Stall, Controller);
          if (Step.done) break;
          if (Offset + Step.value.length > File.Size) {
            Controller.abort();
            throw new Fault("Oversized", "The download is larger than the manifest says");
          }
          Buffer.set(Step.value, Offset);
          Offset += Step.value.length;
          Count(Step.value.length);
        }
      } catch (Failure) {
        Count(-Offset);
        throw Failure;
      }
      if (Offset !== File.Size) {
        Count(-Offset);
        throw new Fault("Truncated", "The download ended early at " + Offset);
      }
    };

    const Obtain = async function (File, Count) {
      const Hosts = Settings.Source.Hosts;
      const Budget = Settings.Net.Rounds * Hosts.length;
      const Causes = [];
      for (let Attempt = 0; Attempt < Budget; Attempt++) {
        if (Attempt && Attempt % Hosts.length === 0) await Backoff(Attempt / Hosts.length);
        const Index = (Favored + Attempt) % Hosts.length;
        const Source = Hosts[Index];
        const Buffer = new Uint8Array(File.Size);
        try {
          await Pull(Source, File, Buffer, Count);
          if ((await Digest(Buffer)) !== File.Sha256) {
            Count(-File.Size);
            throw new Fault("Integrity", "The download does not match its signed checksum");
          }
          Favored = Index;
          Log("downloaded", Source.Name, File.Name, File.Size);
          return Buffer;
        } catch (Failure) {
          Causes.push(Failure.Code || "Network");
          Log("download failed", Source.Name, File.Name, Failure.Code || "", Failure.message);
        }
      }
      const Code = Causes.every(function (Item) { return Item === "Integrity"; }) ? "Integrity" : "Unreachable";
      throw new Fault(Code, "No source delivered " + File.Name);
    };

    const Prepare = async function (Needed, Held) {
      const Total = Needed.reduce(function (Sum, File) { return Sum + File.Size; }, 0);
      let Done = 0;
      const Count = function (Delta) {
        Done += Delta;
        Phase("Download", Total ? Done / Total : 1);
      };
      let Next = 0;
      let Broken = null;
      const Worker = async function () {
        while (!Broken && Next < Needed.length) {
          const File = Needed[Next++];
          try {
            const Bytes = await Obtain(File, Count);
            await Store.Put(Key(File), new Blob([Bytes]));
            Held.add(Key(File));
          } catch (Failure) {
            Broken = Broken || Failure;
          }
        }
      };
      const Lanes = [];
      for (let Lane = 0; Lane < Settings.Net.Parallel; Lane++) Lanes.push(Worker());
      await Promise.all(Lanes);
      if (Broken) throw Broken;
      Phase("Download", 1);
    };

    const Lacking = function (Manifest, Held) {
      const Seen = new Set();
      return Manifest.Files.filter(function (File) {
        if (Held.has(Key(File)) || Seen.has(File.Sha256)) return false;
        Seen.add(File.Sha256);
        return true;
      });
    };

    const Recall = async function () {
      try {
        const Record = await Store.Get(Settings.Store.Release);
        if (!Record || typeof Record.Envelope !== "string") return null;
        return await Read(Record.Envelope);
      } catch (Failure) {
        Log("saved release unusable", Failure && Failure.message);
        return null;
      }
    };

    const Seed = async function () {
      const Held = Packed();
      if (!Held) return null;
      try {
        const Found = await Read(Held.Envelope);
        try {
          await Store.Put(Settings.Store.Release, { Envelope: Found.Envelope, At: Now() });
        } catch (Failure) {
          Log("could not save the shipped release", Failure && Failure.message);
        }
        Log("seeded", Found.Manifest.Version);
        return Found;
      } catch (Failure) {
        Log("shipped release unusable", Failure && Failure.message);
        return null;
      }
    };

    const Owned = async function () {
      try {
        return new Set(await Store.Keys());
      } catch (Failure) {
        Log("saved files unreadable", Failure && Failure.message);
        return new Set();
      }
    };

    const Handle = function (Found, Held, Origin) {
      const Manifest = Found.Manifest;
      const Index = new Map(Manifest.Files.map(function (File) { return [File.Name, File]; }));
      return {
        Version: Manifest.Version,
        Manifest: Manifest,
        Origin: Origin,
        Has: function (Name) {
          return Index.has(Name) || Object.prototype.hasOwnProperty.call(Manifest.Groups, Name);
        },
        Group: function (Name) {
          return Manifest.Groups[Name] || null;
        },
        Open: async function (Name) {
          const File = Index.get(Name);
          if (!File) throw new Fault("Missing", Name + " is not in this release");
          const Saved = await Store.Get(Key(File));
          if (!Saved || Saved.size !== File.Size) throw new Fault("Corrupt", Name + " is missing from this device");
          if ((await Digest(await Saved.arrayBuffer())) !== File.Sha256) throw new Fault("Corrupt", Name + " is damaged on this device");
          return Saved;
        },
        Join: async function (Name, Type) {
          const Parts = [];
          for (const Part of Manifest.Groups[Name]) Parts.push(await this.Open(Part));
          return new Blob(Parts, Type ? { type: Type } : undefined);
        }
      };
    };

    const Run = async function () {
      let Saved = await Recall();
      if (!Saved) Saved = await Seed();
      Log("saved", Saved ? Saved.Manifest.Version : "none");
      if (Saved) Target = Saved.Manifest.Version;
      Phase("Check", 0);

      let Found = null;
      let Causes = [];
      try {
        Found = await Find(Saved ? 1 : Settings.Net.Rounds);
      } catch (Failure) {
        Causes = Failure.Causes || [];
        Log("no manifest", Failure.message);
      }
      if (Found && Saved && Compare(Found.Manifest.Version, Saved.Manifest.Version) < 0) {
        Log("older manifest ignored", Found.Manifest.Version, "<", Saved.Manifest.Version);
        Found = null;
      }
      const Choice = Found || Saved;
      if (!Choice) {
        const Nothing = new Fault("Offline", "Nothing to open");
        Nothing.Causes = Causes;
        Nothing.Why = Classify(Causes);
        throw Nothing;
      }

      const Held = await Owned();
      const Fresh = Boolean(Found) && (!Saved || Found.Envelope !== Saved.Envelope);
      const Needed = Lacking(Choice.Manifest, Held);
      Log("cache", Held.size, Choice.Manifest.Files.length - Needed.length, Needed.length);
      if (!Found && Needed.length) {
        const Nothing = new Fault("Offline", "Nothing to open");
        Nothing.Causes = Causes;
        Nothing.Why = Classify(Causes);
        throw Nothing;
      }
      if (!Needed.length) {
        if (Fresh) await Keep(Found);
        Phase("Download", 1);
        return Handle(Choice, Held, Fresh ? "Network" : Found ? "Cache" : "Offline");
      }

      Target = Choice.Manifest.Version;
      Busy = Boolean(Saved) && Fresh && Lacking(Saved.Manifest, Held).length === 0;
      Log("plan", Needed.length, Choice.Manifest.Files.length);
      Phase("Download", 0);
      try {
        await Prepare(Needed, Held);
      } catch (Failure) {
        Log("release failed", Choice.Manifest.Version, Failure.Code || "", Failure.message);
        Busy = false;
        if (Saved && Fresh && Lacking(Saved.Manifest, Held).length === 0) {
          Target = Saved.Manifest.Version;
          return Handle(Saved, Held, "Fallback");
        }
        throw Failure;
      }
      Busy = false;
      if (Fresh) await Keep(Found);
      Target = Choice.Manifest.Version;
      return Handle(Choice, Held, Fresh ? "Network" : "Cache");
    };

    const Keep = async function (Found) {
      try {
        await Store.Put(Settings.Store.Release, { Envelope: Found.Envelope, At: Now() });
        Log("saved for offline", Found.Manifest.Version);
      } catch (Failure) {
        Log("could not save", Failure && Failure.message);
      }
    };

    return { Run: Run, Find: Find };
  };

  return {
    Create: Create,
    Database: Database,
    Fault: Fault,
    Classify: Classify,
    Vet: Vet,
    Parse: Parse,
    Compare: Compare,
    Hex: Hex,
    Decode: Decode
  };
})();

if (typeof module !== "undefined") module.exports = Backend;
