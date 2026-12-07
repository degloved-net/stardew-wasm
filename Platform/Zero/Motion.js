const Motion = (function () {
  const Gray = "#7a7a7a";

  const Tune = function (Cover, Settings) {
    Cover.style.setProperty("--Appear", Settings.Appear + "ms");
    Cover.style.setProperty("--Fade", Settings.Fade + "ms");
    Cover.style.setProperty("--Dim", Settings.Dim + "ms");
    Cover.style.setProperty("--Ramp", Settings.Ramp + "ms");
    Cover.style.setProperty("--Dissolve", Settings.Dissolve + "ms");
  };

  const Swapper = function (Layers, Delay) {
    let Front = -1;
    let Out = -1;
    let Wanted = "";
    let Busy = false;
    let Timer = 0;

    const Settle = function () {
      Busy = false;
      Out = -1;
      Layers.forEach(function (Layer, Index) {
        if (Index !== Front) Layer.textContent = "";
      });
      if (Wanted !== Layers[Front].textContent) Begin(Wanted);
    };

    const Begin = function (Next) {
      const Old = Front;
      let Back = 0;
      while (Back === Old || Back === Out) Back++;
      Layers[Back].textContent = Next;
      Layers[Back].style.opacity = "1";
      if (Old >= 0) Layers[Old].style.opacity = "0";
      Out = Old;
      Front = Back;
      Busy = true;
      clearTimeout(Timer);
      Timer = setTimeout(Settle, Delay());
    };

    return function (Next, Hard) {
      Wanted = Next;
      if (Front >= 0 && Layers[Front].textContent === Next) return;
      if (Busy && !Hard) return;
      Begin(Next);
    };
  };

  const Meter = function (Fill) {
    let Real = 0;
    let Level = 0;
    return {
      Real: function (Fraction) {
        Real = Math.max(Real, Fraction);
      },
      Draw: function (Now, Zero, Total) {
        Level = Math.max(Level, Math.min(Real, Math.min(1, Math.max(0, (Now - Zero) / Total))));
        Fill.style.width = (Level * 100).toFixed(2) + "%";
      }
    };
  };

  const Dim = function (Cover, Fill) {
    Cover.classList.add("Failed");
    Fill.style.background = Gray;
  };

  return { Tune: Tune, Swapper: Swapper, Meter: Meter, Dim: Dim };
})();

if (typeof module !== "undefined") module.exports = Motion;
