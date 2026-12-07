const Test = require("node:test");
const Assert = require("node:assert/strict");
const Crypto = require("node:crypto");
const Fs = require("node:fs");
const Os = require("node:os");
const Path = require("node:path");
const Backend = require("../Zero/Backend.js");
const Publish = require("../Zero/Publish.js");
const BaseConfig = require("../Zero/Config.js");

const Pair = function () {
  const Made = Crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const Public = Made.publicKey.export({ format: "jwk" });
  return { Private: Made.privateKey, Key: { kty: Public.kty, crv: Public.crv, x: Public.x, y: Public.y } };
};

const Good = Pair();
const Other = Pair();

const Settings = function (Key) {
  const Copy = JSON.parse(JSON.stringify(BaseConfig));
  Copy.Source.Key = Key;
  Copy.Source.Hosts = [
    { Name: "One", Template: "https://one.test/{Repo}/{Ref}/{Path}", Bust: true },
    { Name: "Two", Template: "https://two.test/{Repo}/{Ref}/{Path}", Bust: false }
  ];
  Copy.Net.Rounds = 2;
  Copy.Net.Backoff = 0;
  return Copy;
};

const Write = function (Base, Version, Files) {
  const Parts = Version.split(".");
  const Folder = Path.join(Base, "Platform", "Releases", Parts[0], Parts[1], Parts[2]);
  for (const Name of Object.keys(Files)) {
    const Target = Path.join(Folder, Name);
    Fs.mkdirSync(Path.dirname(Target), { recursive: true });
    Fs.writeFileSync(Target, Files[Name]);
  }
};

const Sign = function (Base, Pairing) {
  const Target = Path.join(Base, "Key.json");
  Fs.writeFileSync(Target, JSON.stringify(Pairing.Private.export({ format: "jwk" })));
  return Publish.Publish(Base, Target).Manifest;
};

const Chunks = function (Seed) {
  return {
    "Content.tar00": Buffer.from("alpha-" + Seed + "-" + "x".repeat(3000)),
    "Content.tar01": Buffer.from("bravo-" + Seed + "-" + "y".repeat(2000)),
    "Framework/dotnet.js": Buffer.from("code-" + Seed),
    "Framework/Lib.wasm": Buffer.from("wasm-" + Seed)
  };
};

const World = function (Pairing) {
  const Base = Fs.mkdtempSync(Path.join(Os.tmpdir(), "Stardew-"));
  Write(Base, "26.12.1", Chunks("one"));
  Sign(Base, Pairing);
  const State = { Base: Base, Down: new Set(), Corrupt: new Set(), Hits: [] };
  State.Fetch = async function (Url) {
    const Parsed = new URL(Url);
    const Host = Parsed.hostname === "one.test" ? "One" : "Two";
    const Path_ = Parsed.pathname.split("/main/")[1];
    State.Hits.push(Host + ":" + Path_);
    if (State.Down.has(Host)) throw new TypeError("network down");
    if (State.Down.has("All")) throw new TypeError("network down");
    const Target = Path.join(Base, Path_);
    if (!Fs.existsSync(Target)) return new Response("missing", { status: 404 });
    const Bytes = Buffer.from(Fs.readFileSync(Target));
    if (State.Corrupt.has(Host + ":" + Path_) || State.Corrupt.has("*:" + Path_)) Bytes[0] ^= 1;
    return new Response(Bytes, { status: 200 });
  };
  return State;
};

const Memory = function () {
  const Map_ = new Map();
  return {
    Map: Map_,
    Get: async function (Name) { return Map_.get(Name); },
    Put: async function (Name, Value) { Map_.set(Name, Value); },
    Keys: async function () { return Array.from(Map_.keys()); },
    Delete: async function (Name) { Map_.delete(Name); }
  };
};

const Engine = function (State, Store, Key, Extra) {
  return Backend.Create(Object.assign({
    Config: Settings(Key),
    Fetch: State.Fetch,
    Subtle: Crypto.webcrypto.subtle,
    Store: Store,
    Sleep: async function () {},
    Now: Date.now
  }, Extra || {}));
};

const Blobs = function (State) {
  return State.Hits.filter(function (Hit) { return !/Latest\.json$/.test(Hit); });
};

Test("a first start downloads, verifies and saves every file", async function () {
  const State = World(Good);
  const Store = Memory();
  const Release = await Engine(State, Store, Good.Key).Run();
  Assert.equal(Release.Version, "26.12.1");
  Assert.equal(Release.Origin, "Network");
  Assert.equal(Blobs(State).length, 4);
  const Joined = Buffer.from(await (await Release.Join("Content.tar")).arrayBuffer());
  Assert.equal(Joined.toString().startsWith("alpha-one-"), true);
  Assert.equal(Joined.toString().includes("bravo-one-"), true);
  Assert.equal(Release.Group("Content.tar").length, 2);
  Assert.ok(Store.Map.get("Current").Envelope);
});

Test("a second start with nothing new downloads nothing", async function () {
  const State = World(Good);
  const Store = Memory();
  await Engine(State, Store, Good.Key).Run();
  State.Hits.length = 0;
  const Release = await Engine(State, Store, Good.Key).Run();
  Assert.equal(Release.Origin, "Cache");
  Assert.equal(Blobs(State).length, 0);
});

Test("an update downloads only the files that changed", async function () {
  const State = World(Good);
  const Store = Memory();
  await Engine(State, Store, Good.Key).Run();
  Write(State.Base, "26.12.2", { "Framework/Lib.wasm": Buffer.from("wasm-two") });
  const Next = Sign(State.Base, Good);
  Assert.equal(Next.Version, "26.12.2");
  Assert.equal(Next.Files.length, 4);
  State.Hits.length = 0;
  const Seen = [];
  const Release = await Engine(State, Store, Good.Key, { Report: function (Event) { Seen.push(Event.Updating); } }).Run();
  Assert.equal(Release.Version, "26.12.2");
  Assert.equal(Release.Origin, "Network");
  Assert.deepEqual(Blobs(State), ["One:Platform/Releases/26/12/2/Framework/Lib.wasm"]);
  Assert.equal(Seen.includes(true), true);
  Assert.equal(Buffer.from(await (await Release.Open("Framework/Lib.wasm")).arrayBuffer()).toString(), "wasm-two");
  Assert.equal(Buffer.from(await (await Release.Open("Framework/dotnet.js")).arrayBuffer()).toString(), "code-one");
});

Test("a manifest signed with another key is refused and nothing runs from it", async function () {
  const State = World(Other);
  const Store = Memory();
  await Assert.rejects(Engine(State, Store, Good.Key).Run(), function (Problem) {
    Assert.equal(Problem.Code, "Offline");
    Assert.equal(Problem.Why, "Signature");
    return true;
  });
  Assert.equal(Blobs(State).length, 0);
});

Test("a forged manifest never replaces a saved release", async function () {
  const State = World(Good);
  const Store = Memory();
  await Engine(State, Store, Good.Key).Run();
  const Forged = World(Other);
  Write(Forged.Base, "26.12.9", { "Framework/Lib.wasm": Buffer.from("evil") });
  Sign(Forged.Base, Other);
  State.Fetch = Forged.Fetch;
  const Release = await Engine(State, Store, Good.Key).Run();
  Assert.equal(Release.Version, "26.12.1");
  Assert.equal(Release.Origin, "Offline");
});

Test("an older manifest is ignored: no rollbacks", async function () {
  const State = World(Good);
  const Store = Memory();
  Write(State.Base, "26.12.2", { "Framework/Lib.wasm": Buffer.from("wasm-two") });
  Sign(State.Base, Good);
  await Engine(State, Store, Good.Key).Run();
  const Old = World(Good);
  State.Fetch = Old.Fetch;
  const Release = await Engine(State, Store, Good.Key).Run();
  Assert.equal(Release.Version, "26.12.2");
  Assert.equal(Release.Origin, "Offline");
});

Test("a stale mirror answering first does not hide a newer release on another mirror", async function () {
  const State = World(Good);
  const Stale = Fs.readFileSync(Path.join(State.Base, "Latest.json"));
  Write(State.Base, "26.12.2", { "Framework/Lib.wasm": Buffer.from("wasm-two") });
  Sign(State.Base, Good);
  const Plain = State.Fetch;
  State.Fetch = async function (Url) {
    if (new URL(Url).hostname === "two.test" && /Latest\.json$/.test(Url)) return new Response(Stale, { status: 200 });
    if (new URL(Url).hostname === "one.test" && /Latest\.json$/.test(Url)) await new Promise(function (Done) { setTimeout(Done, 50); });
    return Plain(Url);
  };
  const Release = await Engine(State, Memory(), Good.Key).Run();
  Assert.equal(Release.Version, "26.12.2");
});

Test("a damaged file from one mirror is thrown away and fetched from the next", async function () {
  const State = World(Good);
  State.Corrupt.add("One:Platform/Releases/26/12/1/Content.tar00");
  const Store = Memory();
  const Release = await Engine(State, Store, Good.Key).Run();
  Assert.equal(Release.Version, "26.12.1");
  Assert.equal(State.Hits.includes("Two:Platform/Releases/26/12/1/Content.tar00"), true);
  const Saved = await Release.Open("Content.tar00");
  Assert.equal(Buffer.from(await Saved.arrayBuffer()).toString().startsWith("alpha-one-"), true);
});

Test("a file damaged on every mirror is never saved and fails as Integrity", async function () {
  const State = World(Good);
  State.Corrupt.add("*:Platform/Releases/26/12/1/Content.tar00");
  const Store = Memory();
  await Assert.rejects(Engine(State, Store, Good.Key).Run(), function (Problem) {
    Assert.equal(Problem.Code, "Integrity");
    return true;
  });
  const Digest = Crypto.createHash("sha256").update(Chunks("one")["Content.tar00"]).digest("hex");
  Assert.equal(Store.Map.has("Sha256:" + Digest), false);
  Assert.equal(Store.Map.has("Current"), false);
});

Test("a release that cannot be fetched falls back to the saved one", async function () {
  const State = World(Good);
  const Store = Memory();
  await Engine(State, Store, Good.Key).Run();
  Write(State.Base, "26.12.2", { "Framework/Lib.wasm": Buffer.from("wasm-two") });
  Sign(State.Base, Good);
  State.Corrupt.add("*:Platform/Releases/26/12/2/Framework/Lib.wasm");
  const Release = await Engine(State, Store, Good.Key).Run();
  Assert.equal(Release.Version, "26.12.1");
  Assert.equal(Release.Origin, "Fallback");
  const Record = JSON.parse(JSON.parse(Store.Map.get("Current").Envelope).Manifest);
  Assert.equal(Record.Version, "26.12.1");
});

Test("with no network a complete saved release still opens", async function () {
  const State = World(Good);
  const Store = Memory();
  await Engine(State, Store, Good.Key).Run();
  State.Down.add("All");
  const Release = await Engine(State, Store, Good.Key).Run();
  Assert.equal(Release.Origin, "Offline");
  Assert.equal(Release.Version, "26.12.1");
});

Test("with no network and nothing saved it fails as Offline", async function () {
  const State = World(Good);
  State.Down.add("All");
  await Assert.rejects(Engine(State, Memory(), Good.Key).Run(), function (Problem) {
    Assert.equal(Problem.Code, "Offline");
    return true;
  });
});

Test("the shipped release seeds a new device and its files download on first start", async function () {
  const State = World(Good);
  const Envelope = Fs.readFileSync(Path.join(State.Base, "Latest.json"), "utf8");
  const Store = Memory();
  State.Down.add("One");
  const Release = await Engine(State, Store, Good.Key, { Baseline: function () { return { Envelope: Envelope }; } }).Run();
  Assert.equal(Release.Version, "26.12.1");
  Assert.equal(Store.Map.has("Current"), true);
  Assert.equal(State.Hits.some(function (Hit) { return Hit.startsWith("Two:Platform"); }), true);
});

Test("a damaged saved file is caught when it is opened", async function () {
  const State = World(Good);
  const Store = Memory();
  const Release = await Engine(State, Store, Good.Key).Run();
  const Digest = Crypto.createHash("sha256").update(Chunks("one")["Framework/dotnet.js"]).digest("hex");
  Store.Map.set("Sha256:" + Digest, new Blob([Buffer.from("code-one").fill(65)]));
  await Assert.rejects(Release.Open("Framework/dotnet.js"), function (Problem) {
    Assert.equal(Problem.Code, "Corrupt");
    return true;
  });
});

Test("manifests with unsafe or inconsistent entries are rejected", function () {
  const Config = Settings(Good.Key);
  const Entry = { Name: "A.bin", Path: "Platform/Releases/26/12/1/A.bin", Size: 1, Sha256: "a".repeat(64) };
  const Make = function (Change) {
    return Object.assign({ Product: "Stardew", Version: "26.12.1", Files: [Entry], Groups: {} }, Change);
  };
  Assert.doesNotThrow(function () { Backend.Vet(Make({}), Config); });
  Assert.throws(function () { Backend.Vet(Make({ Product: "Sup" }), Config); });
  Assert.throws(function () { Backend.Vet(Make({ Version: "1.2" }), Config); });
  Assert.throws(function () { Backend.Vet(Make({ Files: [Object.assign({}, Entry, { Path: "Platform/../Secret" })] }), Config); });
  Assert.throws(function () { Backend.Vet(Make({ Files: [Object.assign({}, Entry, { Path: "/etc/passwd" })] }), Config); });
  Assert.throws(function () { Backend.Vet(Make({ Files: [Object.assign({}, Entry, { Sha256: "xyz" })] }), Config); });
  Assert.throws(function () { Backend.Vet(Make({ Files: [Object.assign({}, Entry, { Size: Config.Net.Limit + 1 })] }), Config); });
  Assert.throws(function () { Backend.Vet(Make({ Files: [Entry, Entry] }), Config); });
  Assert.throws(function () { Backend.Vet(Make({ Groups: { G: ["Nope"] } }), Config); });
});

Test("chunk groups are derived in order and a gap is refused", function () {
  const Found = Publish.Groups(["Content.tar01", "Content.tar00", "Framework/X.wasm0", "Framework/X.wasm1", "Other.js"]);
  Assert.deepEqual(Found, { "Content.tar": ["Content.tar00", "Content.tar01"], "Framework/X.wasm": ["Framework/X.wasm0", "Framework/X.wasm1"] });
  Assert.throws(function () { Publish.Groups(["A.tar00", "A.tar02"]); });
});
