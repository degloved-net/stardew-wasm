const Fs = require("node:fs");
const Path = require("node:path");

const Compose = function (Folder) {
  const Style = Fs.readFileSync(Path.join(Folder, "Console.css"), "utf8");
  const Code = Fs.readFileSync(Path.join(Folder, "Console.js"), "utf8");
  const Slot = 'const Style = "";';
  if (Code.split(Slot).length !== 2) throw new Error("Console.js has no single Style slot");
  return Code.replace(Slot, function () { return "const Style = " + JSON.stringify(Style) + ";"; });
};

const Prepare = function (Source) {
  const Original = Fs.readFileSync(Source, "utf8");
  if (Original.indexOf("DevConsole") !== -1) throw new Error("The source already has the console");
  return Compose(__dirname) + Original;
};

if (require.main === module) {
  const Root = Path.resolve(__dirname, "..", "..");
  const Folder = Path.join(Root, "Platform", "Releases", ...process.argv[3].split("/"), "Framework");
  Fs.mkdirSync(Folder, { recursive: true });
  const Target = Path.join(Folder, "dotnet.js");
  Fs.writeFileSync(Target, Prepare(process.argv[2]));
  console.log(Target);
}

Prepare.Compose = Compose;
module.exports = Prepare;
