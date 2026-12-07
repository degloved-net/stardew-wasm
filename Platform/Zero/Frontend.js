const Frontend = (function () {
  const Pause = function (Time) {
    return new Promise(function (Resolve) { setTimeout(Resolve, Time); });
  };

  const Pascal = function (Text) {
    return String(Text).split(/[^A-Za-z0-9.]+/).filter(Boolean).map(function (Word) { return Word.charAt(0).toUpperCase() + Word.slice(1); }).join("");
  };

  const Size = function (Bytes) {
    const Amount = Math.max(0, Bytes);
    return Amount >= 1048576 ? (Amount / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(Amount / 1024)) + " KB";
  };

  const Phrase = function (Parts) {
    const Head = String(Parts[0]);
    const Rest = Parts.slice(1).map(String);
    if (Head === "manifest") return "Manifest Found " + Rest[0] + " " + Rest[1];
    if (Head === "manifest failed") return "Manifest Failed " + Rest[0] + (Rest[1] ? " " + Rest[1] : "");
    if (Head === "download failed") return "Download Failed " + Rest[1] + " " + Rest[0] + (Rest[2] ? " " + Rest[2] : "");
    if (Head === "downloaded") return "Download Done " + Rest[1] + " " + Rest[0] + " " + Size(Number(Rest[2]));
    if (Head === "plan") return "Plan Download " + Rest[0] + " Of " + Rest[1];
    if (Head === "saved") return Rest[0] === "none" ? "Local None" : "Local Release " + Rest[0];
    if (Head === "seeded") return "Seeded Release " + Rest[0];
    if (Head === "no manifest") return "Manifest None";
    if (Head === "older manifest ignored") return "Manifest Older " + Rest[0];
    if (Head === "release failed") return "Update Failed " + Rest[0] + (Rest[1] ? " " + Rest[1] : "");
    if (Head === "storage ready") return "Storage Ready " + Rest[0] + " Ms";
    if (Head === "storage blocked") return "Storage Blocked By Another Tab";
    if (Head === "storage unavailable") return "Storage Unavailable Using Memory Only";
    if (Head === "cache") return "Cache Holds " + Rest[0] + " Files, Release Has " + Rest[1] + " Cached And " + Rest[2] + " Missing";
    if (Head === "saved for offline") return "Saved Release " + Rest[0];
    return [Pascal(Head)].concat(Rest.map(Pascal)).join(" ");
  };

  const Say = function (Text) {
    if (window.Arx && window.Arx.Push) window.Arx.Push(Text);
  };

  const Missing = function () {
    const Needs = [
      ["indexedDB", typeof indexedDB !== "undefined"],
      ["fetch", typeof fetch === "function"],
      ["streams", typeof ReadableStream === "function"],
      ["crypto", Boolean(window.crypto && window.crypto.subtle)],
      ["TextDecoder", typeof TextDecoder === "function"],
      ["WebAssembly", typeof WebAssembly === "object"]
    ];
    return Needs.filter(function (Need) { return !Need[1]; }).map(function (Need) { return Need[0]; });
  };

  const Baseline = function () {
    const Shelf = document.getElementById("Baseline");
    if (!Shelf) return null;
    try {
      return JSON.parse(Shelf.textContent);
    } catch (Failure) {
      return null;
    }
  };

  const Start = async function () {
    const Born = Date.now();
    Say("Launcher Start");
    Say("Browser " + (navigator.userAgent.match(/(Firefox|Edg|Chrome|Safari)\/[\d.]+/) || ["Unknown"])[0].replace("/", " "));
    Say("Screen " + window.innerWidth + " By " + window.innerHeight + " At " + (window.devicePixelRatio || 1) + "x");
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(function (Space) {
        Say("Storage Used " + Size(Space.usage || 0) + " Of " + Size(Space.quota || 0));
      }, function () {});
    }
    const Cover = document.getElementById("Cover");
    const Fill = document.getElementById("Fill");
    const Edition = document.getElementById("Edition");
    const Canvas = document.getElementById("canvas");
    let Version = "";
    let Updating = false;
    let Failed = null;
    let Seen = false;
    let Alive = Born;
    let Opened = false;
    let Limit = Config.Net.Watchdog;
    let Last = "none";
    let Beat = 0;

    const Meter = Motion.Meter(Fill);
    const Swap = Motion.Swapper(Array.from(Edition.children), function () { return Config.Motion.Fade; });
    Motion.Tune(Cover, Config.Motion);

    const Words = function (Hard) {
      Swap(Failed ? "Error " + Failed : Updating ? "(Updating)" : Version, Hard);
    };

    const Unveil = function () {
      if (Seen) return;
      Seen = true;
      Cover.classList.add("Shown");
      Words();
    };

    const Abort = function (Code, Detail) {
      if (Failed) return;
      Failed = Code;
      clearInterval(Ticker);
      Motion.Dim(Cover, Fill);
      Cover.classList.remove("Out");
      Cover.style.display = "";
      if (!Seen) setTimeout(Unveil, Math.max(0, Born + Config.Motion.Blank - Date.now()));
      Updating = false;
      Words(true);
      if (Code === "E13") Say("Stalled After " + Last);
      Say("Error " + Code);
      Errors.Record(Code, Detail, Version || Config.Shipped);
    };

    const Draw = function () {
      const Now = Date.now();
      if (!Failed && !Opened && Now - Alive > Limit) {
        Abort("E13", "no progress for " + Limit + " ms, last step " + Last);
        return;
      }
      if (!Failed && !Opened && Now - Alive > Beat + 10000) {
        Beat = Now - Alive;
        Say("Still Waiting After " + Last + " " + Math.round(Beat / 1000) + " Seconds");
      }
      if (!Seen && Now - Born >= Config.Motion.Blank) Unveil();
      Meter.Draw(Now, Born + Config.Motion.Blank, Config.Motion.Pace);
    };

    const Ticker = setInterval(Draw, 50);

    const Report = function (Event) {
      Alive = Date.now();
      Beat = 0;
      Last = Event.Phase || Last;
      if (Failed) return;
      if (Event.Version && (Event.Version !== Version || Event.Updating !== Updating)) {
        if (Event.Updating !== Updating) Say(Event.Updating ? "Update Begin " + Event.Version : "Update End");
        Version = Event.Version;
        Updating = Boolean(Event.Updating);
        if (Seen) Words();
      }
      Meter.Real(Event.Fraction);
    };

    window.addEventListener("unhandledrejection", function (Event) {
      if (!Opened) Abort("E11", Errors.Describe(Event.reason || {}));
    });

    const Absent = Missing();
    if (Absent.length) {
      return Abort("E10", "missing: " + Absent.join(", ") + (window.isSecureContext === false ? " | page is not a secure context" : ""));
    }

    navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(function () {});
    Saves.Install(Config);

    const Engine = Backend.Create({
      Config: Config,
      Fetch: fetch.bind(window),
      Subtle: crypto.subtle,
      Store: Backend.Database(Config, function () { Say(Phrase(Array.prototype.slice.call(arguments))); }),
      Sleep: Pause,
      Now: Date.now,
      Log: function () { Say(Phrase(Array.prototype.slice.call(arguments))); },
      Baseline: Baseline,
      Report: Report
    });

    let Release = null;
    try {
      Release = await Engine.Run();
    } catch (Problem) {
      return Abort(Errors.Which(Problem), Errors.Describe(Problem));
    }
    if (Failed) return;
    Updating = false;
    Version = Release.Version;
    Words();
    Say("Release " + Release.Version + " " + Release.Origin);
    Say("Boot Start");
    Limit = Config.Net.Watchdog * 5;
    Alive = Date.now();

    try {
      await Runtime.Boot({
        Config: Config,
        Release: Release,
        Canvas: Canvas,
        Report: Report,
        Log: Say,
        Opened: function () {
          Opened = true;
          Say("Boot Done");
          clearInterval(Ticker);
          Fill.style.width = "100%";
          Cover.classList.add("Out");
          setTimeout(function () { Cover.style.display = "none"; }, Config.Motion.Dissolve + 50);
        }
      });
    } catch (Problem) {
      Abort(Errors.Which(Problem) === "E11" ? "E12" : Errors.Which(Problem), Errors.Describe(Problem));
    }
  };

  return { Start: Start };
})();

if (typeof module !== "undefined") module.exports = Frontend;
