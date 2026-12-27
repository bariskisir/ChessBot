import { Chess } from "chess.js";
import type { Snapshot } from "../sites/reader";

export interface Clock {
  left: number;
  initial: number;
  bonus: number;
  running: boolean;
}

export function milliseconds(text: string) {
  const clean = text.replace(/[\s\u200e\u200f]/g, "").replace(",", ".");
  if (!/^\d{1,3}(:\d\d?){0,2}(\.\d{1,3})?$/.test(clean)) return null;
  const numbers = clean.split(":").map(Number);
  if (numbers.slice(1).some((n) => n >= 60)) return null;
  return Math.round(numbers.reduce((a, b) => 60 * a + b, 0) * 1000);
}

export function control(text: string) {
  const match = /(\d+(?:\.\d+)?)\s*(?:(?:min(?:ute)?s?\s*)?[|+]\s*(\d+)|min)/i.exec(
    text.replace("½", "0.5").replace("¼", "0.25").replace("¾", "0.75"),
  );
  if (!match) return;
  const initial = Number(match[1]) * 60000,
    bonus = Number(match[2] ?? 0) * 1000;
  if (initial > 0 && initial <= 86400000 && bonus <= 3600000) return { initial, bonus };
}

function discover() {
  for (const el of document.querySelectorAll(
    "[data-time-control],.game__meta .setup .clock,.game-info-time-control,.time-control-component,.game-info-component [title],.time-control-selector-component .selected",
  )) {
    const result = control(
      ["title", "data-time-control", "aria-label"]
        .map((name) => el.getAttribute(name))
        .concat(el.textContent)
        .join(" "),
    );
    if (result) return result;
  }
  if (location.hostname.endsWith("lichess.org")) {
    const id = location.pathname.slice(1, 9);
    for (const script of document.scripts) {
      if (script.src || !script.text.includes(id)) continue;
      const block = /"clock"\s*:\s*(\{[^{}]{1,1000}\})/.exec(script.text)?.[1];
      if (!block) continue;
      try {
        const { initial, increment } = JSON.parse(block);
        if (
          Number.isFinite(initial) &&
          initial > 0 &&
          initial <= 86400 &&
          Number.isFinite(increment) &&
          increment >= 0 &&
          increment <= 3600
        )
          return { initial: initial * 1000, bonus: increment * 1000 };
      } catch {}
    }
  }
}

export class Watches {
  private source: Element | null = null;
  private path = "";
  private sample = 0;
  private since = 0;
  private active = false;
  private rules = { initial: 0, bonus: 0 };
  sampleClock({ mode, root, player }: Snapshot): Clock | null {
    if (mode === "speed" || mode === "puzzle") return null;
    const container = root.querySelector(
      mode === "chess"
        ? "#board-layout-player-bottom .clock-component,#board-layout-player-bottom .clock"
        : player === "w"
          ? ".rclock-white"
          : ".rclock-black",
    );
    if (!container) return null;
    const label = container.querySelector(".time,.clock-time,[role=timer],[data-time]") ?? container;
    const ms = milliseconds(label.textContent ?? "");
    if (ms === null) return null;
    const running =
      container.matches(".running,.clock-player-turn,.active") || !!container.closest(".player-info.active");
    if (label !== this.source || this.path !== location.pathname) {
      this.path = location.pathname;
      this.source = label;
      this.rules = discover() ?? { initial: ms, bonus: 0 };
      this.since = Date.now();
    }
    if (ms !== this.sample || running !== this.active) this.since = Date.now();
    this.active = running;
    this.sample = ms;
    const left = Math.max(0, ms - (running ? Date.now() - this.since : 0));
    const { initial, bonus } = this.rules;
    return container.querySelector(".berserk,.berserked")
      ? { initial: initial / 2, bonus: 0, left, running }
      : { left, running, initial, bonus };
  }
}

export function firstTurn(fen: string) {
  const game = new Chess(fen);
  if (game.moveNumber() > 1) return false;
  const base = new Chess(),
    layout = fen.split(" ")[0] + " ";
  return game.turn() === "w"
    ? base.fen().startsWith(layout)
    : base.moves({ verbose: true }).some((m) => m.after.startsWith(layout));
}
export function forecast(fen: string, clock: Clock) {
  const { left, initial, bonus } = clock;
  const [layout, , , , quiet, number] = fen.split(" ");
  const weight = Array.from(layout!.toLowerCase()).reduce(
    (sum, p) => sum + (p === "q" ? 4 : p === "r" ? 2 : /[bn]/.test(p) ? 1 : 0),
    0,
  );
  const horizon = Math.max(
    51 - Number(number),
    8 + Math.min(16, Math.ceil((weight * 2) / 3)) + Math.min(8, Math.floor(Number(quiet) / 8)),
  );
  const reserve = Math.max(1000, Math.min(initial * 0.03, 10000));
  const available = Math.max(0, (left - 600) / 4);
  const emergency = left <= reserve * 2;
  const share = (left - reserve + (horizon - 1) * bonus) / horizon;
  const search = Math.floor(Math.min(available, emergency ? 250 : share));
  return { search, delay: emergency ? 0 : search };
}
