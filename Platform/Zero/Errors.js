const Errors = (function () {
  const Which = function (Problem) {
    if (Problem.Code === "Offline") {
      if (Problem.Why === "Signature") return "E5";
      if (Problem.Why === "Format") return "E6";
      if (Problem.Why === "Missing") return "E2";
      if (Problem.Why === "Blocked") return "E3";
      return navigator.onLine === false ? "E1" : "E4";
    }
    if (Problem.Code === "Corrupt") return "E9";
    if (Problem.Code === "Integrity") return "E7";
    if (Problem.Code === "Unreachable") return "E8";
    return "E11";
  };

  const Describe = function (Problem) {
    let Text = (Problem.Code ? Problem.Code + ": " : "") + (Problem.message || String(Problem));
    if (Problem.Why) Text += " | why " + Problem.Why;
    if (Problem.Causes && Problem.Causes.length) {
      Text += " | " + Problem.Causes.map(function (Item) { return Item.Source + " " + Item.Code + (Item.Status ? " " + Item.Status : ""); }).join(", ");
    }
    return Text.slice(0, 600);
  };

  const Record = function (Code, Detail, Version) {
    const Settings = Config.Errors;
    try {
      const Old = JSON.parse(localStorage.getItem(Settings.Log) || "[]");
      Old.push({ At: new Date().toISOString(), Code: Code, Meaning: Settings.Codes[Code], Detail: Detail, Version: Version, Online: navigator.onLine });
      localStorage.setItem(Settings.Log, JSON.stringify(Old.slice(-Settings.Keep)));
      localStorage.setItem(Settings.Table, JSON.stringify(Settings.Codes));
    } catch (Failure) {}
  };

  return { Which: Which, Describe: Describe, Record: Record };
})();

if (typeof module !== "undefined") module.exports = Errors;
