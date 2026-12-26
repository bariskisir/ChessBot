import { useState, useEffect, useRef } from "react";
import { Session, emptyState } from "../play/Session";
import { Options } from "./Options";
import { Readout } from "./Readout";
import { usePlacement } from "./usePlacement";
import pawn from "../../public/icons/icon-32.png";

const version = chrome.runtime.getManifest().version;

export function App() {
  const [view, setView] = useState(emptyState);
  const [open, setOpen] = useState(false);
  const tab = useRef<HTMLButtonElement>(null);
  const session = useRef<Session>(null);
  useEffect(() => {
    const current = new Session(setView);
    session.current = current;
    return () => current.dispose();
  }, []);
  const { preferences: p, running, notice, problem } = view;
  const { box, anchored, style, drag } = usePlacement(p.panelPos, (panelPos) =>
    session.current?.change({ panelPos }),
  );
  return (
    <div
      className="dock"
      ref={box}
      style={style}
      data-open={open}
      data-left={anchored}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          setOpen(false);
          tab.current?.focus();
        }
      }}
    >
      <div className="surface" role="region" aria-label="ChessBot" data-running={running}>
        <header {...drag}>
          <div className="brand">
            <img src={pawn} alt="" draggable={false} />
            ChessBot <small>v{version}</small>
          </div>
          <button className="run" disabled={!view.ready} onClick={() => session.current?.toggle()}>
            {running ? "Stop" : "Start"}
          </button>
        </header>
        <Readout view={view} />
        <div className="foot">
          <span className="message" role="status" data-error={problem} title={notice}>
            {notice}
          </span>
          <button
            disabled={!view.ready}
            ref={tab}
            className="tab"
            aria-label="Advanced settings"
            title="Advanced settings"
            aria-expanded={open}
            aria-controls="options"
            onClick={() => setOpen(!open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </div>
        <div className="drawer" inert={!open}>
          <div className="clip">
            <div id="options">
              <Options value={p} lowTime={view.lowTime} change={(patch) => session.current?.change(patch)} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
