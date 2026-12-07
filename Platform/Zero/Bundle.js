const Crypto = require("node:crypto");
const Fs = require("node:fs");
const Path = require("node:path");

const Baseline = function (Folder, Root) {
  const Shipped = /Shipped: "([^"]+)"/.exec(Fs.readFileSync(Path.join(Folder, "Config.js"), "utf8"))[1];
  const Parts = /^(\d{2})\.(\d{2})\.(\d+)$/.exec(Shipped);
  if (!Parts) throw new Error("Shipped is not a version: " + Shipped);
  const Release = Path.join(Root, "Platform", "Releases", Parts[1], Parts[2], String(Number(Parts[3])));
  const Signed = Path.join(Release, "Signed.json");
  if (!Fs.existsSync(Signed)) throw new Error("No Signed.json for " + Shipped + ". Run Publish.js Sign for that release first.");
  const Text = Fs.readFileSync(Signed, "utf8");
  const Manifest = JSON.parse(JSON.parse(Text).Manifest);
  if (Manifest.Version !== Shipped) throw new Error("Signed.json is for " + Manifest.Version + " but Shipped is " + Shipped);
  for (const File of Manifest.Files) {
    const Target = Path.join(Root, File.Path);
    if (!Fs.existsSync(Target)) throw new Error("Missing release file " + File.Path);
    const Bytes = Fs.readFileSync(Target);
    if (Bytes.length !== File.Size || Crypto.createHash("sha256").update(Bytes).digest("hex") !== File.Sha256) {
      throw new Error(File.Path + " does not match its signed manifest. Run Publish.js Sign again.");
    }
  }
  const Json = JSON.stringify({ Envelope: Text }).replace(/</g, "\\u003c");
  return '<script type="application/json" id="Baseline">' + Json + "</script>\n";
};

const Bundle = function (Source, Output, Changes, Root, Packed) {
  const Folder = Path.dirname(Source);
  const Page = Fs.readFileSync(Source, "utf8");
  const Built = Page.replace(/<script src="([A-Za-z]+\.js)"><\/script>/g, function (Whole, Name) {
    let Code = Name === "Console.js" && Fs.existsSync(Path.join(Folder, "Prepare.js")) ? require(Path.join(Folder, "Prepare.js")).Compose(Folder) : Fs.readFileSync(Path.join(Folder, Name), "utf8");
    for (const [From, To] of Changes || []) Code = Code.split(From).join(To);
    if (Code.indexOf("</script") !== -1) throw new Error(Name + " contains a closing script tag");
    return "<script>\n" + Code + "</script>";
  });
  const Kinds = { png: "image/png", svg: "image/svg+xml" };
  const Inlined = Built.replace(/(url\(|src="|href=")([A-Za-z]+)\.(png|svg)(\)|")/g, function (Match, Open, Name, Kind, Close) {
    return Open + "data:" + Kinds[Kind] + ";base64," + Fs.readFileSync(Path.join(Folder, Name + "." + Kind)).toString("base64") + Close;
  });
  const Cut = Inlined.indexOf("<script>");
  const Shelf = Packed || (Root ? Baseline(Folder, Root) : "");
  const Whole = Shelf ? Inlined.slice(0, Cut) + Shelf + Inlined.slice(Cut) : Inlined;
  Fs.mkdirSync(Path.dirname(Output), { recursive: true });
  Fs.writeFileSync(Output, Whole);
  return Whole.length;
};

if (require.main === module) {
  const Root = Path.resolve(__dirname, "..", "..");
  const Size = Bundle(Path.join(__dirname, "Launcher.html"), Path.join(Root, "Platform", "Dist", "Launcher.html"), [], Root);
  console.log("Platform/Dist/Launcher.html " + Size + " bytes, with the shipped release embedded");
}

Bundle.Baseline = Baseline;
module.exports = Bundle;
