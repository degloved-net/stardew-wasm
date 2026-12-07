const Fs = require("node:fs");
const Path = require("node:path");

const Prepare = function (Source) {
  const Style = Fs.readFileSync(Path.join(__dirname, "Console.css"), "utf8");
  const Code = Fs.readFileSync(Path.join(__dirname, "Console.js"), "utf8");
  const Original = Fs.readFileSync(Source, "utf8");
  if (Original.indexOf("DevConsole") !== -1) throw new Error("The source already has the console");
  const Head = "(function () { const Sheet = document.createElement(\"style\"); Sheet.textContent = " + JSON.stringify(Style) + "; document.head.appendChild(Sheet); })();\n";
  return Head + Code + Original;
};

if (require.main === module) {
  const Root = Path.resolve(__dirname, "..", "..");
  const Folder = Path.join(Root, "Platform", "Releases", ...process.argv[3].split("/"), "Framework");
  Fs.mkdirSync(Folder, { recursive: true });
  const Target = Path.join(Folder, "dotnet.js");
  Fs.writeFileSync(Target, Prepare(process.argv[2]));
  console.log(Target);
}

module.exports = Prepare;
