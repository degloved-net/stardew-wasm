const Frontend = (function () {
  const Pause = function (Time) {
    return new Promise(function (Resolve) { setTimeout(Resolve, Time); });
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
      Errors.Record(Code, Detail, Version || Config.Shipped);
    };

    const Draw = function () {
      const Now = Date.now();
      if (!Failed && !Opened && Now - Alive > Config.Net.Watchdog) {
        Abort("E13", "no progress for " + Config.Net.Watchdog + " ms");
        return;
      }
      if (!Seen && Now - Born >= Config.Motion.Blank) Unveil();
      Meter.Draw(Now, Born + Config.Motion.Blank, Config.Motion.Pace);
    };

    const Ticker = setInterval(Draw, 50);

    const Report = function (Event) {
      Alive = Date.now();
      if (Failed) return;
      if (Event.Version && (Event.Version !== Version || Event.Updating !== Updating)) {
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
      Store: Backend.Database(Config),
      Sleep: Pause,
      Now: Date.now,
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

    try {
      await Runtime.Boot({
        Config: Config,
        Release: Release,
        Canvas: Canvas,
        Report: Report,
        Opened: function () {
          Opened = true;
          clearInterval(Ticker);
          Fill.style.width = "100%";
          setTimeout(function () {
            Cover.classList.add("Out");
            setTimeout(function () { Cover.style.display = "none"; }, Config.Motion.Dissolve + 50);
          }, 300);
        }
      });
    } catch (Problem) {
      Abort(Errors.Which(Problem) === "E11" ? "E12" : Errors.Which(Problem), Errors.Describe(Problem));
    }
  };

  return { Start: Start };
})();

if (typeof module !== "undefined") module.exports = Frontend;
