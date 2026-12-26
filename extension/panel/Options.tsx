import { engines, getEngine } from "../search/catalog";
import { availability } from "../preferences/availability";
import { limits, type RangeKey, type Settings, type ToggleKey } from "../preferences/schema";

type Controls = { value: Settings; lowTime: boolean; change: (patch: Partial<Settings>) => void };

export function Options({ value, change, lowTime }: Controls) {
  const allowed = availability(value, lowTime);
  const reason = (key: ToggleKey | RangeKey) => {
    if (allowed[key]) return;
    if (key === "lines" || key === "averageMove")
      return lowTime ? "Best Move is active for this match" : "Enable Average Move";
    if (key === "mistakeKeep") return "Set Mistake above 0%";
    if (key === "autoPlayDelay" && value.autoPlay) return "Turn off Dynamic Delay";
    return "Enable Auto Play";
  };
  const toggle = (key: ToggleKey, label: string) => (
    <label
      className="switch"
      title={reason(key) ?? (key === "autoNewMatch" ? "Continue to the next game or tournament" : label)}
    >
      <input
        type="checkbox"
        aria-label={label}
        disabled={!allowed[key]}
        checked={allowed[key] && value[key]}
        onChange={(event) => change({ [key]: event.currentTarget.checked })}
      />
      {label}
    </label>
  );
  const slider = (key: RangeKey, label: string) => {
    const [min, max, step] = limits[key];
    const n = key === "lines" && !allowed.lines ? 1 : value[key];
    const scale = key === "autoPlayDelay" ? 1000 : 1;
    const display =
      key === "autoPlayDelay"
        ? (n / scale).toFixed(1) + "s"
        : key === "mistakeProbability"
          ? n + "%"
          : key === "mistakeKeep"
            ? n.toFixed(1)
            : n;
    return (
      <label className="slider" title={reason(key) ?? label}>
        <span>{label}</span>
        <input
          aria-label={label}
          type="range"
          disabled={!allowed[key]}
          min={min / scale}
          max={max / scale}
          step={step / scale}
          value={n / scale}
          onChange={(e) => change({ [key]: Math.round(e.currentTarget.valueAsNumber * scale * 10) / 10 })}
        />
        <b aria-hidden="true">{display}</b>
      </label>
    );
  };
  return (
    <>
      <section aria-label="Engine settings">
        <select
          aria-label="Engine"
          value={value.engine}
          onChange={(e) => change({ engine: getEngine(e.target.value).id })}
        >
          {Object.entries(engines).map(([id, engine]) => (
            <option key={id} value={id}>
              {engine.name} · {engine.elo}
            </option>
          ))}
        </select>
        {slider("depth", "Depth")}
        <div className="pair">
          {toggle("averageMove", "Average Move")}
          {slider("lines", "Variations")}
        </div>
        <div className="pair">
          {slider("mistakeProbability", "Mistake")}
          {slider("mistakeKeep", "Keep Eval")}
        </div>
      </section>
      <section aria-label="Play settings">
        <div className="pair">
          {toggle("autoPlay", "Auto Play")}
          {toggle("humanize", "Humanize")}
        </div>
        <div className="pair">
          {toggle("dynamicDelay", "Dynamic Delay")}
          {slider("autoPlayDelay", "Random Delay")}
        </div>
        <div className="pair">
          {toggle("autoNewMatch", "Auto New Match")}
          {toggle("autoRematch", "Auto Rematch")}
        </div>
      </section>
    </>
  );
}
