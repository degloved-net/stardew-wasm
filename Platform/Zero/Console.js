(function () {
  const Version = 5;
  const Style = "";
  const Keep = 400;
  const Shown = 120;
  const Previous = window.ArxConsole;
  if (Previous && Previous.Version >= Version) return;

  const State = { Version: Version, Lines: Previous ? Previous.Lines : [], Hosts: Previous ? Previous.Hosts : new Map(), Dead: false, Destroy: null };
  if (Previous) Previous.Destroy();
  window.ArxConsole = State;

  const Arx = window.Arx || (window.Arx = { Lines: [], Listen: null });
  if (!Arx.Push) {
    Arx.Push = function (Text) {
      const Line = { At: performance.now(), Text: Text };
      Arx.Lines.push(Line);
      if (Arx.Lines.length > Keep) Arx.Lines.shift();
      if (Arx.Listen) Arx.Listen(Line);
    };
  }

  let Open = false;
  let Root = null;
  let Timer = 0;
  let Count = State.Lines.length ? State.Lines[State.Lines.length - 1].Id : 0;
  let Current = "";
  let Release = "";
  const Born = performance.now();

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

  const Add = function (Level, Message, Abs, Mark) {
    Count += 1;
    State.Lines.push({ Abs: Abs, Level: Level, Text: Message, Id: Count, Mark: Mark });
    if (State.Lines.length > Keep) State.Lines.shift();
  };

  for (const Level of ["log", "info", "warn", "error"]) {
    const Real = console[Level].bind(console);
    console[Level] = function () {
      if (!State.Dead) Add(Level, Array.prototype.map.call(arguments, Text).join(" "), performance.now(), "");
      Real.apply(null, arguments);
    };
  }

  const Take = function (Line) {
    if (Line.Seen) return;
    Line.Seen = true;
    Add("log", Line.Text, Line.At, "Arx");
  };
  Arx.Lines.forEach(Take);
  Arx.Listen = Take;

  const Name = function (Url) {
    try {
      const Parsed = new URL(Url, location.href);
      return Parsed.protocol === "blob:" ? "blob" : Parsed.host || Parsed.protocol.replace(":", "");
    } catch (Failure) {
      return "page";
    }
  };

  const Fetched = window.fetch;
  const Real = Fetched.bind(window);
  window.fetch = function (Input, Init) {
    if (State.Dead) return Real(Input, Init);
    const Url = typeof Input === "string" ? Input : Input && Input.url ? Input.url : String(Input);
    const Key = Name(Url);
    let Entry = State.Hosts.get(Key);
    if (!Entry) {
      Entry = { Active: 0, Done: 0, Failed: 0, Bytes: 0, Slowest: 0, Last: "-" };
      State.Hosts.set(Key, Entry);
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

  const Edition = function () {
    const Holder = document.getElementById("Edition");
    const Live = Holder ? Array.from(Holder.children).filter(function (Layer) { return Layer.style.opacity === "1"; }).pop() : null;
    return Live ? Live.textContent : "";
  };

  const Swap = function (Next) {
    if (!Root || Next === Current) return;
    const Faces = Root.querySelectorAll(".Stamp span");
    const Old = Array.from(Faces).find(function (Face) { return Face.classList.contains("On"); });
    const Fresh = Array.from(Faces).find(function (Face) { return Face !== Old; });
    Fresh.textContent = Next;
    Fresh.classList.add("On");
    if (Old) Old.classList.remove("On");
    Current = Next;
  };

  const Build = function () {
    if (!document.getElementById("DevStyle")) {
      const Sheet = Make("style");
      Sheet.id = "DevStyle";
      Sheet.textContent = Style;
      document.head.appendChild(Sheet);
    }
    Root = Make("div");
    Root.id = "DevConsole";
    const Card = Make("div", "Sheet");
    const Head = Make("div", "Head");
    const Stamp = Make("div", "Stamp");
    Stamp.append(Make("span"), Make("span"));
    Head.append(Make("div", "Name", "ARX Console for " + Product()), Stamp);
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
    Card.append(Head, Stats, Net, Log, Foot);
    Root.append(Card);
    Copy.addEventListener("click", function () {
      const Body = State.Lines.map(function (Line) { return Clock(Line.Abs) + " " + Line.Text; }).join("\n");
      if (navigator.clipboard) navigator.clipboard.writeText(Body).then(function () {
        Copy.textContent = "Copied";
        setTimeout(function () { Copy.textContent = "Copy log"; }, 1400);
      });
    });
    Clear.addEventListener("click", function () {
      State.Lines.length = 0;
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
    const Said = Edition();
    if (Said) Swap(Said);
    if (Said && !/^(\(|Error)/.test(Said)) Release = Said;
    const Graphics = window.uewUseWebGL ? "WebGL 2" : navigator.gpu ? "WebGPU" : "none";
    const Fill = document.getElementById("Fill");
    const Share = Fill ? parseFloat(Fill.style.width) / 100 || 0 : 0;
    const Phases = typeof Config === "object" && Config.Phases ? Config.Phases : null;
    const Label = !Phases ? "waiting" : Share < Phases.Check[1] ? "checking" : Share < Phases.Download[1] ? "downloading" : Share < Phases.Start[1] ? "starting" : "extracting";
    if (!Release) {
      const Local = State.Lines.find(function (Line) { return /^Local Release /.test(Line.Text); });
      if (Local) Release = Local.Text.slice(14);
    }
    Put("Version", Release || "-");
    Put("Step", Splash && Splash.textContent ? Splash.textContent : Label);
    Put("Progress", Percent ? Percent.textContent : Math.round(Share * 100) + "%");
    Put("Elapsed", Clock(performance.now() - Born));
    Put("Graphics", Graphics);
    Put("Memory", performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + " MB" : "-");
    const Net = Root.querySelector(".Net");
    Net.textContent = "";
    for (const [Key, Entry] of State.Hosts) {
      const Row = Make("div");
      Row.append(Make("span", Entry.Failed ? "Bad" : "", Key), Make("em", "", Entry.Active + " active"), Make("em", "", Entry.Done + " done"), Make("em", Entry.Failed ? "Bad" : "", Entry.Failed + " failed"), Make("em", "", (Entry.Bytes / 1048576).toFixed(1) + " MB"), Make("em", "", "slowest " + Math.round(Entry.Slowest) + " ms"), Make("em", "", "last " + Entry.Last));
      Net.append(Row);
    }
    const Log = Root.querySelector(".Log");
    const Last = State.Lines.length ? State.Lines[State.Lines.length - 1].Id : 0;
    if (Log.dataset.last !== String(Last) || !Last) {
      Log.dataset.last = String(Last);
      const Stuck = Log.scrollHeight - Log.scrollTop - Log.clientHeight < 40;
      Log.textContent = "";
      for (const Line of State.Lines.slice(-Shown)) {
        const Row = Make("div", Line.Mark || (Line.Level === "error" ? "Fail" : Line.Level === "warn" ? "Warn" : ""));
        Row.append(Make("i", "", Clock(Line.Abs)), document.createTextNode(Line.Text));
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
      Current = "";
      Root.querySelectorAll(".Stamp span").forEach(function (Face) { Face.classList.remove("On"); Face.textContent = ""; });
      Draw();
      requestAnimationFrame(function () { Root.classList.add("Open"); });
      Timer = setInterval(function () {
        if (!Visible()) return Toggle(false);
        Draw();
      }, 120);
    } else {
      Root.classList.remove("Open");
      clearInterval(Timer);
    }
  };

  const Watch = setInterval(function () {
    const Cover = document.getElementById("Cover");
    if (Cover && getComputedStyle(Cover).display !== "none" && !Cover.classList.contains("Shown")) Cover.classList.add("Shown");
  }, 200);

  const Key = function (Event) {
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
  };
  window.addEventListener("keydown", Key, true);

  State.Destroy = function () {
    State.Dead = true;
    clearInterval(Timer);
    clearInterval(Watch);
    window.removeEventListener("keydown", Key, true);
    const Cover = document.getElementById("Cover");
    if (Cover) Cover.classList.remove("Dev");
    if (Root) Root.remove();
    const Sheet = document.getElementById("DevStyle");
    if (Sheet) Sheet.remove();
  };
})();
