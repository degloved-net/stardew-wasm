(function () {
  const Keep = 400;
  const Shown = 120;
  const Lines = [];
  const Hosts = new Map();
  const Born = performance.now();
  let Began = 0;
  let Open = false;
  let Root = null;
  let Timer = 0;
  let Count = 0;

  const Clock = function (Time) {
    const Total = Math.max(0, Math.floor(Time / 1000));
    return String(Math.floor(Total / 60)).padStart(2, "0") + ":" + String(Total % 60).padStart(2, "0");
  };

  const Text = function (Value) {
    if (typeof Value === "string") return Value;
    if (Value instanceof Error) return Value.message;
    try {
      return JSON.stringify(Value);
    } catch (Failure) {
      return String(Value);
    }
  };

  for (const Level of ["log", "info", "warn", "error"]) {
    const Native = console[Level].bind(console);
    console[Level] = function () {
      Count += 1;
      Lines.push({ Time: performance.now() - Began, Level: Level, Text: Array.prototype.map.call(arguments, Text).join(" "), Id: Count });
      if (Lines.length > Keep) Lines.shift();
      Native.apply(null, arguments);
    };
  }

  const Name = function (Url) {
    try {
      const Parsed = new URL(Url, location.href);
      return Parsed.protocol === "blob:" ? "blob" : Parsed.host || Parsed.protocol.replace(":", "");
    } catch (Failure) {
      return "page";
    }
  };

  const Real = window.fetch.bind(window);
  window.fetch = function (Input, Init) {
    const Url = typeof Input === "string" ? Input : Input && Input.url ? Input.url : String(Input);
    const Key = Name(Url);
    let Entry = Hosts.get(Key);
    if (!Entry) {
      Entry = { Active: 0, Done: 0, Failed: 0, Bytes: 0, Slowest: 0, Last: "-" };
      Hosts.set(Key, Entry);
    }
    Entry.Active += 1;
    const Start = performance.now();
    return Real(Input, Init).then(function (Response) {
      Entry.Active -= 1;
      Entry.Done += 1;
      Entry.Bytes += Number(Response.headers.get("content-length")) || 0;
      Entry.Slowest = Math.max(Entry.Slowest, performance.now() - Start);
      Entry.Last = String(Response.status);
      if (!Response.ok) Entry.Failed += 1;
      return Response;
    }, function (Failure) {
      Entry.Active -= 1;
      Entry.Failed += 1;
      Entry.Last = "error";
      throw Failure;
    });
  };

  const Visible = function () {
    const Cover = document.getElementById("Cover");
    return Boolean(Cover) && getComputedStyle(Cover).display !== "none";
  };

  const Make = function (Tag, Class, Content) {
    const Node = document.createElement(Tag);
    if (Class) Node.className = Class;
    if (Content !== undefined) Node.textContent = Content;
    return Node;
  };

  const Product = function () {
    const Corner = document.querySelector("#Corner > span");
    return Corner && Corner.textContent.trim() ? Corner.textContent.trim() : "this game";
  };

  const Build = function () {
    Root = Make("div");
    Root.id = "DevConsole";
    const Sheet = Make("div", "Sheet");
    const Head = Make("div", "Head");
    const Title = Make("div", "Name");
    Title.append(Make("span", "", "ARX Console for " + Product()));
    const Keys = Make("div", "Keys");
    Keys.append(Make("kbd", "", "/"), Make("kbd", "", "Esc"));
    Head.append(Title, Keys);
    const Stats = Make("div", "Stats");
    for (const Label of ["Version", "Step", "Progress", "Elapsed", "Graphics", "Memory"]) {
      if (Label === "Graphics" && window.uewGpuCheck === undefined) continue;
      const Tile = Make("div", "Tile");
      Tile.append(Make("b", "", Label), Make("span", "", "-"));
      Tile.dataset.k = Label;
      Stats.append(Tile);
    }
    const Net = Make("div", "Net");
    const Log = Make("div", "Log");
    const Foot = Make("div", "Foot");
    const Buttons = Make("div");
    const Copy = Make("button", "", "Copy log");
    const Clear = Make("button", "", "Clear");
    Buttons.append(Copy, Clear);
    Foot.append(Make("span", "", "Press / to close"), Buttons);
    Sheet.append(Head, Stats, Net, Log, Foot);
    Root.append(Sheet);
    Copy.addEventListener("click", function () {
      const Body = Lines.map(function (Line) { return Clock(Line.Time) + " " + Line.Text; }).join("\n");
      if (navigator.clipboard) navigator.clipboard.writeText(Body).then(function () {
        Copy.textContent = "Copied";
        setTimeout(function () { Copy.textContent = "Copy log"; }, 1400);
      });
    });
    Clear.addEventListener("click", function () {
      Lines.length = 0;
      Draw();
    });
    document.body.appendChild(Root);
  };

  const Put = function (Label, Value) {
    const Tile = Root.querySelector('.Tile[data-k="' + Label + '"] span');
    if (Tile && Tile.textContent !== Value) Tile.textContent = Value;
  };

  const Draw = function () {
    if (!Root) return;
    const Splash = document.getElementById("splash-status");
    const Percent = document.getElementById("splash-percent");
    const Edition = Array.from(document.querySelectorAll("#Edition > span")).map(function (Node) { return Node.textContent; }).filter(Boolean).pop();
    const Graphics = window.uewUseWebGL ? "WebGL 2" : navigator.gpu ? "WebGPU" : "none";
    Put("Version", Edition || "-");
    const Fill = document.getElementById("Fill");
    const Share = Fill ? parseFloat(Fill.style.width) / 100 || 0 : 0;
    const Phases = typeof Config === "object" && Config.Phases ? Config.Phases : null;
    const Label = !Phases ? "waiting" : Share < Phases.Check[1] ? "checking" : Share < Phases.Download[1] ? "downloading" : Share < Phases.Start[1] ? "starting" : "extracting";
    Put("Step", Splash && Splash.textContent ? Splash.textContent : Label);
    Put("Progress", Percent ? Percent.textContent : Math.round(Share * 100) + "%");
    Put("Elapsed", Clock(performance.now() - (Began || Born)));
    Put("Graphics", Graphics);
    const Heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + " MB" : "-";
    Put("Memory", Heap);
    const Net = Root.querySelector(".Net");
    Net.textContent = "";
    for (const [Key, Entry] of Hosts) {
      const Row = Make("div");
      const Bad = Make("span", Entry.Failed ? "Bad" : "", Key);
      Row.append(Bad, Make("em", "", Entry.Active + " active"), Make("em", "", Entry.Done + " done"), Make("em", Entry.Failed ? "Bad" : "", Entry.Failed + " failed"), Make("em", "", (Entry.Bytes / 1048576).toFixed(1) + " MB"), Make("em", "", "slowest " + Math.round(Entry.Slowest) + " ms"), Make("em", "", "last " + Entry.Last));
      Net.append(Row);
    }
    const Log = Root.querySelector(".Log");
    const Last = Lines.length ? Lines[Lines.length - 1].Id : 0;
    if (Log.dataset.last !== String(Last) || !Last) {
      Log.dataset.last = String(Last);
      const Stuck = Log.scrollHeight - Log.scrollTop - Log.clientHeight < 40;
      Log.textContent = "";
      for (const Line of Lines.slice(-Shown)) {
        const Row = Make("div", Line.Level === "error" ? "Fail" : Line.Level === "warn" ? "Warn" : "");
        Row.append(Make("i", "", Clock(Line.Time)), document.createTextNode(Line.Text));
        Log.append(Row);
      }
      if (Stuck) Log.scrollTop = Log.scrollHeight;
    }
  };

  const Toggle = function (Want) {
    if (!Root) Build();
    Open = Want === undefined ? !Open : Want;
    const Cover = document.getElementById("Cover");
    if (Cover) Cover.classList.toggle("Dev", Open);
    if (Open) {
      Draw();
      requestAnimationFrame(function () { Root.classList.add("Open"); });
      Timer = setInterval(function () {
        if (!Visible()) return Toggle(false);
        Draw();
      }, 250);
    } else {
      Root.classList.remove("Open");
      clearInterval(Timer);
    }
  };

  const Watch = setInterval(function () {
    const Cover = document.getElementById("Cover");
    if (Cover && getComputedStyle(Cover).display !== "none" && !Cover.classList.contains("Shown")) Cover.classList.add("Shown");
    const Splash = document.getElementById("splash");
    if (Splash && Splash.classList.contains("on") && !Began) Began = performance.now();
  }, 100);

  window.addEventListener("keydown", function (Event) {
    if (Event.ctrlKey || Event.metaKey || Event.altKey) return;
    const Target = Event.target;
    if (Target && /^(INPUT|TEXTAREA)$/.test(Target.tagName)) return;
    if (!Visible()) return;
    if (Event.key === "/") {
      Event.preventDefault();
      Event.stopImmediatePropagation();
      Toggle();
    } else if (Event.key === "Escape" && Open) {
      Event.preventDefault();
      Toggle(false);
    }
  }, true);
})();
