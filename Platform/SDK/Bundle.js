const Test = require("node:test");
const Assert = require("node:assert/strict");
const Crypto = require("node:crypto");
const Fs = require("node:fs");
const Os = require("node:os");
const Path = require("node:path");
const Bundle = require("../Zero/Bundle.js");
const Publish = require("../Zero/Publish.js");

const Setup = function (Shipped) {
  const Root = Fs.mkdtempSync(Path.join(Os.tmpdir(), "Bundle-"));
  const Folder = Path.join(Root, "Platform", "Zero");
  const Release = Path.join(Root, "Platform", "Releases", "26", "12", "1");
  Fs.mkdirSync(Folder, { recursive: true });
  Fs.mkdirSync(Release, { recursive: true });
  Fs.writeFileSync(Path.join(Release, "A.bin"), "alpha");
  Fs.writeFileSync(Path.join(Folder, "Config.js"), 'const Config = { Shipped: "' + (Shipped || "26.12.1") + '" };\n');
  Fs.writeFileSync(Path.join(Folder, "Code.js"), "const Code = 1;\n");
  Fs.writeFileSync(Path.join(Folder, "Logo.png"), Buffer.from([137, 80, 78, 71]));
  Fs.writeFileSync(Path.join(Folder, "Launcher.html"), '<html><body><img src="Logo.png"><script src="Config.js"></script><script src="Code.js"></script></body></html>');
  const Pair = Crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const Key = Path.join(Root, "Key.json");
  Fs.writeFileSync(Key, JSON.stringify(Pair.privateKey.export({ format: "jwk" })));
  Publish.Publish(Root, Key);
  return { Root: Root, Folder: Folder, Release: Release };
};

Test("the bundle is one file with scripts and logo inlined and the signed release embedded", function () {
  const World = Setup();
  const Output = Path.join(World.Root, "Platform", "Dist", "Launcher.html");
  Bundle(Path.join(World.Folder, "Launcher.html"), Output, [], World.Root);
  const Page = Fs.readFileSync(Output, "utf8");
  Assert.equal(/<script src=/.test(Page), false);
  Assert.equal(/src="Logo\.png"/.test(Page), false);
  Assert.equal(Page.includes('src="data:image/png;base64,iVBORw=="'), true);
  const Shelf = /<script type="application\/json" id="Baseline">([\s\S]*?)<\/script>/.exec(Page);
  Assert.ok(Shelf);
  const Held = JSON.parse(Shelf[1]);
  Assert.equal(Held.Envelope, Fs.readFileSync(Path.join(World.Release, "Signed.json"), "utf8"));
  Assert.ok(Page.indexOf('id="Baseline"') < Page.indexOf("const Config"));
});

Test("the build refuses a release file that no longer matches its signature", function () {
  const World = Setup();
  Fs.writeFileSync(Path.join(World.Release, "A.bin"), "tampered");
  Assert.throws(function () { Bundle(Path.join(World.Folder, "Launcher.html"), Path.join(World.Root, "Out.html"), [], World.Root); }, /does not match its signed manifest/);
});

Test("the build refuses a Shipped version that was never signed", function () {
  const World = Setup("26.12.2");
  Assert.throws(function () { Bundle(Path.join(World.Folder, "Launcher.html"), Path.join(World.Root, "Out.html"), [], World.Root); }, /No Signed\.json/);
});

Test("the build refuses a script with a closing script tag", function () {
  const World = Setup();
  Fs.writeFileSync(Path.join(World.Folder, "Code.js"), 'const Bad = "</script>";\n');
  Assert.throws(function () { Bundle(Path.join(World.Folder, "Launcher.html"), Path.join(World.Root, "Out.html"), [], World.Root); }, /closing script tag/);
});

Test("the real repository builds, and its signed release matches the shipped version", function () {
  const Root = Path.resolve(__dirname, "..", "..");
  const Config = require("../Zero/Config.js");
  const Latest = JSON.parse(JSON.parse(Fs.readFileSync(Path.join(Root, "Latest.json"), "utf8")).Manifest);
  Assert.equal(Latest.Product, Config.Product);
  const Envelope = JSON.parse(Fs.readFileSync(Path.join(Root, "Latest.json"), "utf8"));
  const Public = Crypto.createPublicKey({ key: Config.Source.Key, format: "jwk" });
  Assert.equal(Crypto.verify("sha256", Buffer.from(Envelope.Manifest), { key: Public, dsaEncoding: "ieee-p1363" }, Buffer.from(Envelope.Signature, "base64")), true);
  const Shipped = Path.join(Root, "Platform", "Releases", "26", "12", "1", "Signed.json");
  Assert.equal(JSON.parse(JSON.parse(Fs.readFileSync(Shipped, "utf8")).Manifest).Version, Config.Shipped);
});
