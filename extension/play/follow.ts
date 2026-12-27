import type { Settings } from "../preferences/schema";
import { nextArena, visible, clearQueue } from "../sites/arena";
import { clickElement } from "../sites/gesture";
import { pause } from "../platform/messages";
import { readState, removeState, writeState } from "../platform/state";
import { moveSpeed } from "./humanize";

const resume = "round";

export function forget() {
  clearQueue();
  void removeState(resume);
}

export function returning() {
  const value = readState(resume);
  if (!value) return false;
  void removeState(resume);
  return Date.now() - Number(value) < 60000;
}

function actionDelay(kind: string, humanized: boolean) {
  if (kind === "puzzle") return humanized ? Math.round(350 + Math.random() * 350) : 500;
  return humanized ? Math.round(1700 + Math.random() * 1900) : 2500;
}

export function follow(p: Settings) {
  if (!p.autoPlay) return;
  if (location.hostname.endsWith("lichess.org")) {
    {
      const puzzle = visible(
        ".puzzle__feedback.fail .view_solution.show button:last-child,.puzzle__feedback.after button.continue",
      );
      if (puzzle) return { kind: "puzzle", button: puzzle };
    }
    if (!document.querySelector(".round__app .result-wrap .status,.game__meta section.status:not(:empty)"))
      return;
    const next =
      (p.autoNewMatch && visible(".rcontrols .follow-up button.new-opponent")) ||
      (p.autoRematch && visible(".rcontrols .follow-up button.rematch"));
    if (next) return { kind: "round", button: next };
    return;
  }
  const controls =
    ".game-over-modal-shell-buttons button,.game-over-secondary-actions-row-component button,.game-over-modal-component button,.board-modal-component button";
  if (p.autoNewMatch) {
    const arena = nextArena();
    if (arena) return { kind: "arena", button: arena };
    const next =
      visible('[data-cy="game-over-modal-new-game-button"]') ??
      visible(controls, /^new\b/i) ??
      visible("button", /^new (game|match|opponent)\b/i);
    if (next) return { kind: "new game", button: next };
  }
  if (p.autoRematch) {
    const replay =
      visible('[data-control="rematch"],.game-over-button-component.game-over-button-primary') ??
      visible("button", /^rematch\b/i);
    if (replay) return { kind: "rematch", button: replay };
  }
}

export async function trigger(
  action: { kind: string; button: HTMLElement },
  p: Settings,
  signal: AbortSignal,
) {
  const wait = actionDelay(action.kind, p.humanize);
  await pause(wait, signal);
  if (follow(p)?.button !== action.button) return false;
  if (action.kind === "round") await writeState(resume, String(Date.now()));
  await clickElement(action.button, p.humanize, signal, moveSpeed(p.animationSpeed, p.dynamicSpeed));
  signal.throwIfAborted();
  const after = action.kind === "puzzle" ? wait : Math.max(2500, wait);
  await pause(after, signal);
  if (action.kind === "round") await removeState(resume);
  return true;
}
