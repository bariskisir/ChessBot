import { engines, getEngine } from "../search/catalog";
import { availability } from "../preferences/availability";
import { delayChoices, limits, type RangeKey, type Settings, type ToggleKey } from "../preferences/schema";

type Controls = { value: Settings; lowTime: boolean; change: (patch: Partial<Settings>) => void };
const delayLabel = (ms: number) =>
  ms === 0 ? "0s" : ms < 60000 ? ms / 1000 + "s" : ms === 60000 ? "60s" : ms / 60000 + " min";

export function Options({ value, change, lowTime }: Controls) {
  const allowed = availability(value, lowTime);
  const reason = (key: ToggleKey | RangeKey | "autoPlayDelay") => {
    if (allowed[key]) return;
    if (key === "lines" || key === "averageMove")
      return lowTime ? "Best Move is active for this match" : "Enable Average Move";
    if (key === "mistakeProbability" || key === "mistakeKeep")
      return lowTime ? "Best Move is active for this match" : "Set Mistake above 0%";
    if (key === "autoPlayDelay" && value.autoPlay) return "Turn off Dynamic Delay";
    if (key === "dynamicSpeed" && value.autoPlay) return "Enable Humanize";
    if (key === "animationSpeed" && value.autoPlay)
      return value.humanize ? "Turn off Random Speed" : "Enable Humanize";
    return "Enable Auto Play";
  };
  const toggle = (key: ToggleKey, label: string, name = label) => (
    <label
      className="switch"
      title={reason(key) ?? (key === "autoNewMatch" ? "Continue to the next game or tournament" : name)}
    >
      <input
        type="checkbox"
        aria-label={name}
        disabled={!allowed[key]}
        checked={allowed[key] && value[key]}
        onChange={(event) => change({ [key]: event.currentTarget.checked })}
      />
      {label}
    </label>
  );
  const slider = (key: RangeKey, label: string, name = label) => {
    const [min, max, step] = limits[key];
    const n =
      key === "lines" && !allowed.lines
        ? 1
        : key === "mistakeProbability" && !allowed.mistakeProbability
          ? 0
          : value[key];
    const display =
      key === "mistakeProbability" ? n + "%" : key === "mistakeKeep" ? n.toFixed(1) : n;
    return (
      <label className="slider" title={reason(key) ?? name}>
        <span>{label}</span>
        <input
          aria-label={name}
          type="range"
          disabled={!allowed[key]}
          min={min}
          max={max}
          step={step}
          value={n}
          onChange={(e) => change({ [key]: Math.round(e.currentTarget.valueAsNumber * 10) / 10 })}
        />
        <b aria-hidden="true">{display}</b>
      </label>
    );
  };
  const delayIndex = Math.max(0, (delayChoices as readonly number[]).indexOf(value.autoPlayDelay));
  const delay = (
    <label className="slider" title={reason("autoPlayDelay") ?? "Random Delay"}>
      <span>Random</span>
      <input
        aria-label="Random Delay"
        type="range"
        disabled={!allowed.autoPlayDelay}
        min={0}
        max={delayChoices.length - 1}
        step={1}
        value={delayIndex}
        onChange={(e) =>
          change({
            autoPlayDelay: delayChoices[e.currentTarget.valueAsNumber] ?? value.autoPlayDelay,
          })
        }
      />
      <b aria-hidden="true">{delayLabel(value.autoPlayDelay)}</b>
    </label>
  );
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
        <div className="group" role="group" aria-label="Auto settings">
          <span className="group-title">Auto</span>
          <div className="trio">
            {toggle("autoPlay", "Play", "Auto Play")}
            {toggle("autoNewMatch", "New", "Auto New Match")}
            {toggle("autoRematch", "Rematch", "Auto Rematch")}
          </div>
        </div>
        <div className="group" role="group" aria-label="Average Move settings">
          <span className="group-title">Average Move</span>
          <div className="pair">
            {toggle("averageMove", "Enabled", "Average Move")}
            {slider("lines", "Lines", "Variations")}
          </div>
        </div>
        <div className="group" role="group" aria-label="Mistake settings">
          <span className="group-title">Mistake</span>
          <div className="pair">
            {slider("mistakeProbability", "Chance", "Mistake")}
            {slider("mistakeKeep", "Keep Eval")}
          </div>
        </div>
      </section>
      <section aria-label="Play settings">
        <div className="group" role="group" aria-label="Humanize settings">
          <span className="group-title">Humanize</span>
          <div className="trio">
            {toggle("humanize", "Enabled", "Humanize")}
            {toggle("dynamicSpeed", "Random Speed")}
          </div>
          {slider("animationSpeed", "Speed", "Animation Speed")}
        </div>
        <div className="group" role="group" aria-label="Delay settings">
          <span className="group-title">Delay</span>
          <div className="pair">
            {toggle("dynamicDelay", "Dynamic", "Dynamic Delay")}
            {delay}
          </div>
        </div>
      </section>
    </>
  );
}
