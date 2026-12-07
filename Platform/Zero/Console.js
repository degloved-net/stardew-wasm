(function () {
  const Version = 8;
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
    const Date_ = new Date(Time);
    return [Date_.getHours(), Date_.getMinutes(), Date_.getSeconds()].map(function (Part) { return String(Part).padStart(2, "0"); }).join(":");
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
    State.Lines.push({ Abs: Abs, Wall: performance.timeOrigin + Abs, Level: Level, Text: Message, Id: Count, Mark: Mark });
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
        Row.append(Make("i", "", Clock(Line.Abs)), Make("i", "", Real(Line.Wall)), document.createTextNode(Line.Text));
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
