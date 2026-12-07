const Crypto = require("node:crypto");
const Fs = require("node:fs");
const Os = require("node:os");
const Path = require("node:path");
const Config = require("./Config.js");
const Backend = require("./Backend.js");

const Root = Path.resolve(__dirname, "..", "..");
const Secret = process.env.ZEROKEY || Path.join(Os.homedir(), ".zero", "Signing.json");

const Keygen = function (Target) {
  if (Fs.existsSync(Target)) throw new Error("A signing key already exists at " + Target);
  const Pair = Crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  Fs.mkdirSync(Path.dirname(Target), { recursive: true, mode: 0o700 });
  Fs.writeFileSync(Target, JSON.stringify(Pair.privateKey.export({ format: "jwk" })), { mode: 0o600 });
  const Public = Pair.publicKey.export({ format: "jwk" });
  return { kty: Public.kty, crv: Public.crv, x: Public.x, y: Public.y };
};

const Pad = function (Count) {
  return String(Count).padStart(2, "0");
};

const Releases = function (Base) {
  const Folder = Path.join(Base, "Platform", "Releases");
  const Numbers = function (Directory) {
    if (!Fs.existsSync(Directory)) return [];
    return Fs.readdirSync(Directory).filter(function (Name) { return /^\d+$/.test(Name); }).map(Number).sort(function (A, B) { return B - A; });
  };
  const Found = [];
  for (const Year of Numbers(Folder)) {
    for (const Month of Numbers(Path.join(Folder, Pad(Year)))) {
      for (const Version of Numbers(Path.join(Folder, Pad(Year), Pad(Month)))) {
        const Relative = ["Platform", "Releases", Pad(Year), Pad(Month), String(Version)].join("/");
        Found.push({ Relative: Relative, Version: Pad(Year) + "." + Pad(Month) + "." + Version });
      }
    }
  }
  return Found;
};

const Newest = function (Base) {
  const Found = Releases(Base);
  if (!Found.length) throw new Error("No release found under " + Path.join(Base, "Platform", "Releases"));
  return Found[0];
};

const Sha = function (Bytes) {
  return Crypto.createHash("sha256").update(Bytes).digest("hex");
};

const Sign = function (Text, Private) {
  return Crypto.sign("sha256", Buffer.from(Text), { key: Private, dsaEncoding: "ieee-p1363" }).toString("base64");
};

const Walk = function (Folder, Prefix) {
  let Names = [];
  for (const Entry of Fs.readdirSync(Folder, { withFileTypes: true })) {
    const Name = Prefix ? Prefix + "/" + Entry.name : Entry.name;
    if (Entry.isDirectory()) Names = Names.concat(Walk(Path.join(Folder, Entry.name), Name));
    else if (Name !== "Signed.json") Names.push(Name);
  }
  return Names;
};

const Groups = function (Names) {
  const Found = {};
  for (const Name of Names) {
    const Match = /^(.*\.(?:tar|wasm))(\d+)$/.exec(Name);
    if (!Match) continue;
    if (!Found[Match[1]]) Found[Match[1]] = [];
    Found[Match[1]].push({ Index: Number(Match[2]), Name: Name });
  }
  const Result = {};
  for (const Group of Object.keys(Found).sort()) {
    const Parts = Found[Group].sort(function (A, B) { return A.Index - B.Index; });
    Parts.forEach(function (Part, Position) {
      if (Part.Index !== Position) throw new Error("Group " + Group + " has a gap before " + Part.Name);
    });
    Result[Group] = Parts.map(function (Part) { return Part.Name; });
  }
  return Result;
};

const Inherited = function (Base, Release) {
  const Older = Releases(Base).filter(function (Item) { return Backend.Compare(Item.Version, Release.Version) < 0; });
  for (const Item of Older) {
    const Signed = Path.join(Base, Item.Relative, "Signed.json");
    if (Fs.existsSync(Signed)) return JSON.parse(JSON.parse(Fs.readFileSync(Signed, "utf8")).Manifest).Files;
  }
  return [];
};

const Envelope = function (Base, Private, Issued) {
  const Release = Newest(Base);
  const Folder = Path.join(Base, Release.Relative);
  const Own = Walk(Folder, "");
  if (!Own.length) throw new Error("Release " + Release.Version + " has no files");
  const Files = Own.map(function (Name) {
    const Bytes = Fs.readFileSync(Path.join(Folder, Name));
    return { Name: Name, Path: Release.Relative + "/" + Name, Size: Bytes.length, Sha256: Sha(Bytes) };
  });
  const Taken = new Set(Own);
  for (const Old of Inherited(Base, Release)) if (!Taken.has(Old.Name)) Files.push(Old);
  Files.sort(function (A, B) { return A.Name < B.Name ? -1 : A.Name > B.Name ? 1 : 0; });
  for (const File of Files) {
    if (!Fs.existsSync(Path.join(Base, File.Path))) throw new Error("Missing file " + File.Path);
  }
  const Manifest = {
    Product: Config.Product,
    Version: Release.Version,
    Files: Files,
    Groups: Groups(Files.map(function (File) { return File.Name; })),
    Issued: Issued
  };
  Backend.Vet(Manifest, Config);
  const Text = JSON.stringify(Manifest);
  return { Manifest: Text, Signature: Sign(Text, Private) };
};

const Publish = function (Base, Target) {
  const Private = Crypto.createPrivateKey({ key: JSON.parse(Fs.readFileSync(Target, "utf8")), format: "jwk" });
  const Result = Envelope(Base, Private, new Date().toISOString());
  const Text = JSON.stringify(Result, null, 2) + "\n";
  const Release = Newest(Base);
  Fs.writeFileSync(Path.join(Base, Config.Source.Manifest), Text);
  Fs.writeFileSync(Path.join(Base, Release.Relative, "Signed.json"), Text);
  return { Manifest: JSON.parse(Result.Manifest), Release: Release };
};

if (require.main === module) {
  const Command = process.argv[2] || "Sign";
  if (Command === "Keygen") {
    const Public = Keygen(Secret);
    console.log("Signing key written to " + Secret);
    console.log("Put this in Config.js as Source.Key:");
    console.log(JSON.stringify(Public));
  } else if (Command === "Sign") {
    const Made = Publish(Root, Secret);
    const Own = Made.Manifest.Files.filter(function (File) { return File.Path.startsWith(Made.Release.Relative + "/"); });
    console.log("Signed " + Made.Manifest.Version + ": " + Made.Manifest.Files.length + " files, " + Own.length + " in its own folder, into " + Config.Source.Manifest);
  } else {
    console.error("Usage: node Publish.js [Keygen|Sign]");
    process.exit(1);
  }
}

module.exports = { Keygen: Keygen, Newest: Newest, Releases: Releases, Groups: Groups, Sign: Sign, Envelope: Envelope, Publish: Publish };
