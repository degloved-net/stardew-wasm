(function () {
  const Version = 12;
  const Style = "";
  const Keep = 400;
  const Shown = 120;
  const Previous = window.ArxConsole;
  if (Previous && Previous.Version >= Version) return;

  const State = { Version: Version, Lines: Previous ? Previous.Lines : [], Dead: false, Destroy: null };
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
  
  const Clock = function (Time) {
    const Tenths = Math.max(0, Math.floor(Time / 100));
    const Total = Math.floor(Tenths / 10);
    return String(Math.floor(Total / 60)).padStart(2, "0") + ":" + String(Total % 60).padStart(2, "0") + "." + (Tenths % 10);
  };

  const Real = function (Time) {
    const Moment = new Date(Time);
    const Hour = ((Moment.getHours() + 11) % 12) + 1;
    return Hour + ":" + String(Moment.getMinutes()).padStart(2, "0") + ":" + String(Moment.getSeconds()).padStart(2, "0");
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

  const Product = function () {
    const Corner = document.querySelector("#Corner > span");
    return Corner && Corner.textContent.trim() ? Corner.textContent.trim() : "this game";
  };

  const Known = [
    [/Breadcrumbs:\s*Startup_PreInit/, "Starting The Engine"],
    [/Breadcrumbs:\s*Startup_LoadGlobalShaders/, "Loading Shaders"],
    [/Breadcrumbs:\s*Startup_LoadScriptPackages/, "Loading Game Scripts"],
    [/Breadcrumbs:\s*Startup_LoadNonNativePackages/, "Loading Game Data"],
    [/Breadcrumbs:\s*Startup_CreateViewport/, "Setting Up The Display"],
    [/Breadcrumbs:\s*Startup_Total/, "Startup Finished"],
    [/LoadMap:\s*MENU_Main_p/, "Loading The Main Menu"],
    [/OnLoaded LocalID/, "Loading Your Profile"],
    [/Flushed async loaders/, "Finished Loading Assets"],
    [/^\[gl\] frame 1 /, "First Frame Drawn"]
  ];

  const Keep_ = ["WebGL", "WebGPU", "PsyNet", "JSPI", "RocketLeague"];

  const Pretty = function (Message) {
    const Flat = String(Message).replace(/\s+/g, " ").trim();
    for (const [Pattern, Reply] of Known) if (Pattern.test(Flat)) return Reply;
    let Work = Flat.replace(/^\[([\w-]+)\]\s*/, "$1 ");
    Keep_.forEach(function (Word, Index) { Work = Work.split(Word).join("\u0001" + Index + "\u0002"); });
    Work = Work.replace(/_+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
    Work = Work.replace(/[:;,()\[\]{}=<>"'!?|*#]+/g, " ").replace(/\.(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
    Work = Work.replace(/\u0001(\d)\u0002/g, function (Whole, Index) { return Keep_[Number(Index)]; });
    const Cased = Work.split(" ").map(function (Word) { return Word.charAt(0).toUpperCase() + Word.slice(1); }).join(" ");
    return Cased.length > 220 ? Cased.slice(0, 217) + "..." : Cased;
  };

  const Add = function (Level, Message, Abs, Mark) {
    Count += 1;
    State.Lines.push({ Abs: Abs, Wall: performance.timeOrigin + Abs, Level: Level, Text: Message, Id: Count, Mark: Mark });
    if (State.Lines.length > Keep) State.Lines.shift();
  };

  for (const Level of /Stardew/.test(Product()) ? [] : ["log", "info", "warn", "error"]) {
    const Real = console[Level].bind(console);
    console[Level] = function () {
      if (!State.Dead) Add(Level, Pretty(Array.prototype.map.call(arguments, Text).join(" ")), performance.now(), "");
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

  const Visible = function () {
    const Cover = document.getElementById("Cover");
    if (!Cover || Cover.classList.contains("Out")) return false;
    const Look = getComputedStyle(Cover);
    return Look.display !== "none" && Number(Look.opacity) > 0.05;
  };

  const Make = function (Tag, Class, Content) {
    const Node = document.createElement(Tag);
    if (Class) Node.className = Class;
    if (Content !== undefined) Node.textContent = Content;
    return Node;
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
    const Log = Make("div", "Log");
    Card.append(Head, Log);
    Root.append(Card);
    document.body.appendChild(Root);
  };

  const Draw = function () {
    if (!Root) return;
    const Said = Edition();
    if (Said) Swap(Said);
    const Log = Root.querySelector(".Log");
    const Last = State.Lines.length ? State.Lines[State.Lines.length - 1].Id : 0;
    if (Log.dataset.last !== String(Last) || !Last) {
      Log.dataset.last = String(Last);
      const Stuck = Log.scrollHeight - Log.scrollTop - Log.clientHeight < 40;
      Log.textContent = "";
      for (const Line of State.Lines.slice(-Shown)) {
        const Row = Make("div");
        Row.append(Make("i", "", Clock(Line.Abs) + " (" + Real(Line.Wall) + ")"), document.createTextNode(Line.Text));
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
