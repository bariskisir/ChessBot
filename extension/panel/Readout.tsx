import type { CSSProperties } from "react";
import { readSuggestions } from "../play/suggestions";
import type { View } from "../play/Session";

export function Readout({ view }: { view: View }) {
  const { score, side, thinking } = view;
  const { current, history } = readSuggestions(view.recent, thinking);
  const amount = score?.score ?? 0;
  const white =
    score?.mate != null ? (score.mate > 0 ? 100 : 0) : Math.min(100, Math.max(0, 50 + amount * 5));
  const label = !score
    ? "—"
    : score.mate !== null
      ? (score.mate < 0 ? "−" : "") + "M" + Math.abs(score.mate)
      : (amount > 0 ? "+" : "") + amount.toFixed(2);
  const bar = { "--bot-white": white + "%" } as CSSProperties;
  const light = white >= 50;
  return (
    <>
      <div className="moves">
        <span className="mode">{view.average ? "Average Move" : "Best Move"}</span>
        <div className="history" aria-label="Previous suggestions">
          {history.map(({ position, san }) => (
            <span key={position} title={san} data-length={san.length}>
              {san}
            </span>
          ))}
        </div>
        <div className="move" aria-live="polite">
          {thinking ? (
            <span aria-label="Calculating" className="dots">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <strong key={current} data-length={current?.length}>
              {current || "—"}
            </strong>
          )}
        </div>
      </div>
      <div className="score" data-side={side} title="Evaluation for White" style={bar}>
        <span className="white" />
        <span className="black" />
        <b data-end={light === (side === "b")}>{label}</b>
      </div>
    </>
  );
}
