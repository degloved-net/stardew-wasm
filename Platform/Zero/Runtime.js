const Runtime = (function () {
  const Fake = "https://stardew.invalid/";
  const Types = { Wasm: "application/wasm", Json: "application/json", Raw: "application/octet-stream" };

  const Pause = function (Time) {
    return new Promise(function (Resolve) { setTimeout(Resolve, Time); });
  };

  const Pages = async function (Release) {
    const Urls = {};
    for (const File of Release.Manifest.Files) {
      if (!/^Framework\/[^/]+\.js$/.test(File.Name)) continue;
      const Text = (await (await Release.Open(File.Name)).text()).replaceAll("import.meta.url", JSON.stringify(Fake + File.Name));
      Urls[File.Name.slice(10)] = URL.createObjectURL(new Blob([Text], { type: "text/javascript" }));
    }
    return Urls;
  };

  const Create = async function (Options) {
    const Release = Options.Release;
    const Urls = await Pages(Release);
    const Module = await import(Urls["dotnet.js"]);
    const Last = function (Text) {
      return String(Text).split("?")[0].split("/").pop();
    };
    return Module.dotnet
      .withModuleConfig({ canvas: Options.Canvas })
      .withEnvironmentVariable("MONO_SLEEP_ABORT_LIMIT", "99999")
      .withRuntimeOptions([
        "--jiterpreter-minimum-trace-hit-count=500",
        "--jiterpreter-trace-monitoring-period=100",
        "--jiterpreter-trace-monitoring-max-average-penalty=150",
        "--jiterpreter-wasm-bytes-limit=" + 64 * 1024 * 1024,
        "--jiterpreter-table-size=" + 32 * 1024
      ])
      .withResourceLoader(function (Type, Name, Uri) {
        const Short = Urls[Name] ? Name : Last(Name || Uri);
        const Entry = "Framework/" + Short;
        if (Type === "dotnetjs") return Urls[Short];
        if (Type === "manifest") {
          return (async function () {
            const Config = JSON.parse(await (await Release.Open("Framework/blazor.boot.json")).text());
            Config.cacheBootResources = false;
            return new Response(JSON.stringify(Config), { headers: { "Content-Type": Types.Json } });
          })();
        }
        if (Type === "dotnetwasm" && Release.Group(Entry)) {
          return Release.Join(Entry, Types.Wasm).then(function (Whole) {
            return new Response(Whole, { headers: { "Content-Type": Types.Wasm } });
          });
        }
        if (Release.Has(Entry) && !Release.Group(Entry)) {
          return Release.Open(Entry).then(function (Whole) {
            return new Response(Whole, { headers: { "Content-Type": Types.Raw } });
          });
        }
      })
      .create();
  };

  const Boot = async function (Options) {
    const Release = Options.Release;
    const Settings = Options.Config;
    const Report = Options.Report;
    const Phase = function (Name, Share) {
      const Span = Settings.Phases[Name];
      Report({ Phase: Name, Fraction: Span[0] + (Span[1] - Span[0]) * Math.min(1, Math.max(0, Share)) });
    };

    const Note = Options.Log || function () {};
    Phase("Start", 0);
    Note("Engine Loading");
    const Engine = await Create(Options);
    Note("Engine Ready");
    const Exports = await Engine.getAssemblyExports(Engine.getConfig().mainAssemblyName);
    const Bridge = Exports.WasmBootstrap;
    const Writer = {
      Folder: function (Path) { Bridge.CreateContentDirectory(Path); },
      File: function (Path, Bytes) { Bridge.WriteContentFile(Path, Bytes); }
    };
    Phase("Start", 0.5);
    Note("Engine Starting");
    await Engine.runMain();
    await Bridge.PreInit();
    Note("Engine Prepared");
    Phase("Start", 1);

    const Within = function (Work, Limit, Label) {
      let Timer = null;
      const Late = new Promise(function (Resolve, Reject) {
        Timer = setTimeout(function () { Reject(new Error(Label + " did not finish in " + Limit / 1000 + " seconds")); }, Limit);
      });
      return Promise.race([Work, Late]).finally(function () { clearTimeout(Timer); });
    };
    const Restore = async function (Name, Folder, Label) {
      try {
        Note("Reading " + Label);
        const Saved = await Within(Saves.Read(Settings, Name), 15000, "Reading " + Label);
        if (!Saved) {
          Note("No " + Label + " Yet");
          return;
        }
        Note("Restoring " + Label + " " + Math.max(1, Math.round(Saved.size / 1024)) + " KB");
        if (Folder) Bridge.CreateContentDirectory(Folder);
        const Count = await Within(Archive.Extract(Saved, Folder ? Folder + "/" : "/libsdl/saves/", Writer), 60000, "Restoring " + Label);
        Note("Restored " + Label + " " + Count + " Files");
      } catch (Failure) {
        Note("Skipped " + Label + " " + String(Failure && Failure.message ? Failure.message : Failure).replace(/[^A-Za-z0-9 ]+/g, " ").slice(0, 80));
        console.error("Couldn't restore " + Name + "; archive was ignored:", Failure);
      }
    };
    await Restore("Saves.tar", "/libsdl/saves/Saves", "Saves");
    await Restore("DevicePreferences.tar", "", "Device Preferences");

    const Tars = ["Content.tar", "ContentAudio.tar"].filter(function (Name) { return Release.Group(Name); });
    const Sizes = new Map(Release.Manifest.Files.map(function (File) { return [File.Name, File.Size]; }));
    let Total = 0;
    for (const Name of Tars) for (const Part of Release.Group(Name)) Total += Sizes.get(Part);
    let Done = 0;
    let Tick = 0;
    const Step = async function (Bytes) {
      Done += Bytes;
      Phase("Extract", Total ? Done / Total : 1);
      if (++Tick % 64 === 0) await Pause(0);
    };
    for (const Name of Tars) {
      Note("Reading " + Name);
      const Whole = await Release.Join(Name);
      Note("Unpacking " + Name + " " + Math.round(Whole.size / 1048576) + " MB");
      await Archive.Extract(Whole, "/libsdl/", Writer, Step);
      Note("Unpacked " + Name);
    }
    Phase("Extract", 1);

    const Measure = function () {
      const Ratio = window.devicePixelRatio || 1;
      return [Math.round(Options.Canvas.clientWidth * Ratio), Math.round(Options.Canvas.clientHeight * Ratio)];
    };
    const Size = Measure();
    Note("Starting The Game Window " + (Size[0] || 1280) + " By " + (Size[1] || 720));
    await Bridge.Init(Size[0] || 1280, Size[1] || 720);
    new ResizeObserver(function () {
      const Now = Measure();
      if (Now[0] > 0 && Now[1] > 0) {
        try {
          Bridge.Resize(Now[0], Now[1]);
        } catch (Failure) {}
      }
    }).observe(Options.Canvas);
    try {
      void navigator.keyboard?.lock().catch(function () {});
    } catch (Failure) {}
    document.addEventListener("keydown", function (Event) {
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(Event.code)) Event.preventDefault();
    });
    Options.Opened();
    try {
      await Bridge.MainLoop();
    } catch (Failure) {
      if (Failure !== "unwind" && (!Failure || Failure.message !== "unwind")) throw Failure;
    }
  };

  return { Boot: Boot };
})();

if (typeof module !== "undefined") module.exports = Runtime;
