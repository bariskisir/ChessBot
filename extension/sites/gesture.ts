import type { Move } from "chess.js";
import { pause, type Point } from "../platform/messages";
import { grid, names, roles, type Surface } from "./surface";

function points(area: Surface, move: Move, animated: boolean) {
  const frame = area.board.getBoundingClientRect();
  function center(square: string) {
    const { row, col } = grid(square, area.flipped);
    return { x: frame.x + (frame.width * (col + 0.5)) / 8, y: frame.y + (frame.height * (row + 0.5)) / 8 };
  }
  const a = center(move.from),
    b = center(move.to);
  const segments = animated ? 6 : area.mode === "chess" ? 1 : 2;
  return Array.from({ length: segments + 1 }, (_, i) => ({
    x: a.x + ((b.x - a.x) * i) / segments,
    y: a.y + ((b.y - a.y) * i) / segments,
  }));
}

async function request(path: Point[], signal: AbortSignal) {
  const token = crypto.randomUUID();
  const send = (points: Point[]) => chrome.runtime.sendMessage({ target: "pointer", token, points });
  const cancel = () => void send([]).catch(() => {});
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const answer = await send(path);
    signal.throwIfAborted();
    if (!answer?.ok) throw Error(answer?.error ?? "Pointer unavailable");
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

function fire(target: Element, at: Point, phase: "down" | "move" | "up") {
  const options = {
    view: window,
    bubbles: true,
    cancelable: true,
    buttons: phase === "up" ? 0 : 1,
    clientX: at.x,
    clientY: at.y,
  };
  target.dispatchEvent(
    new PointerEvent("pointer" + phase, { ...options, pointerType: "mouse", pointerId: 1, isPrimary: true }),
  );
  target.dispatchEvent(new MouseEvent("mouse" + phase, options));
  if (phase === "up") target.dispatchEvent(new MouseEvent("click", options));
}

export async function gesture(area: Surface, move: Move, animated: boolean, signal: AbortSignal) {
  const path = points(area, move, animated);
  if (area.mode !== "chess") return request(path, signal);
  const first = path[0]!;
  const target = (p: Point) => document.elementFromPoint(p.x, p.y) ?? area.board;
  const origin = target(first);
  if (!area.board.contains(origin)) throw Error("Board obstructed");
  signal.throwIfAborted();
  fire(origin, first, "down");
  try {
    for (const point of path.slice(1)) {
      if (animated) await pause(16, signal);
      signal.throwIfAborted();
      fire(target(point), point, "move");
    }
    const last = path.at(-1)!;
    fire(target(last), last, "up");
  } finally {
    if (signal.aborted)
      origin.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1, bubbles: true }));
  }
}

export function promotion(area: Surface, kind = "q") {
  const selector =
    area.mode === "chess"
      ? `.promotion-window .promotion-piece.${area.player}${kind}`
      : `#promotion-choice square:has(piece.${names.find((n) => roles[n] === kind)})`;
  return Array.from(area.root.querySelectorAll<HTMLElement>(selector)).find(
    (el) => el.getClientRects().length > 0,
  );
}
export async function choosePiece(area: Surface, button: HTMLElement, signal: AbortSignal) {
  signal.throwIfAborted();
  const rect = button.getBoundingClientRect();
  const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  if (area.mode !== "chess") return request([point], signal);
  fire(button, point, "down");
  fire(button, point, "up");
}
