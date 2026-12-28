import type { Move } from "chess.js";
import type { Drag, Point, PointerPoint } from "../platform/messages";
import { grid, names, roles, type Surface } from "./surface";

let cursor: Point | null = null;
if (typeof window !== "undefined")
  window.addEventListener(
    "pointermove",
    (event) => {
      cursor = { x: event.clientX, y: event.clientY };
    },
    { capture: true, passive: true },
  );

function random(min: number, max: number) {
  return min + Math.random() * (max - min);
}
function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}
function jitter(amount: number) {
  return random(-amount, amount);
}

export function animationScale(speed = 3) {
  const level = clamp(speed, 1, 10);
  if (level <= 3) return Math.pow(1.35, 3 - level);
  const delta = level - 3;
  return Math.pow(1.35, -delta - 0.18 * delta * delta);
}

function squarePoint(area: Surface, square: string): Point {
  const frame = area.board.getBoundingClientRect();
  const { row, col } = grid(square, area.flipped);
  const wide = frame.width / 8;
  const high = frame.height / 8;
  return {
    x: frame.x + (col + 0.5) * wide + random(-0.24, 0.24) * wide,
    y: frame.y + (row + 0.5) * high + random(-0.24, 0.24) * high,
  };
}

function elementPoint(rect: DOMRect): Point {
  return {
    x: rect.left + rect.width * random(0.32, 0.68),
    y: rect.top + rect.height * random(0.32, 0.68),
  };
}

function curvePoint(from: Point, to: Point, t: number, bend: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const nx = distance ? -dy / distance : 0;
  const ny = distance ? dx / distance : 0;
  const c1x = from.x + dx * 0.32 + nx * bend;
  const c1y = from.y + dy * 0.32 + ny * bend;
  const c2x = from.x + dx * 0.68 + nx * bend * 0.85;
  const c2y = from.y + dy * 0.68 + ny * bend * 0.85;
  const u = 1 - t;
  return {
    x: u * u * u * from.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * to.x,
    y: u * u * u * from.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * to.y,
  };
}

function hoverPath(to: Point, animated: boolean, quick: boolean, speed = 3) {
  if (!animated) return { points: [{ x: to.x, y: to.y, wait: 0 }] as PointerPoint[], press: 0 };
  const scale = quick ? Math.min(1, animationScale(speed)) : animationScale(speed);
  const stepScale = Math.min(1, Math.sqrt(scale));
  const from = cursor ?? { x: to.x + random(-120, 120), y: to.y + random(-120, 120) };
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const minSteps = scale < 0.04 ? 1 : scale < 1 ? 2 : 3;
  const maxSteps = Math.max(minSteps, Math.round((quick ? 6 : 12) * stepScale));
  const steps = clamp(Math.round((distance / (quick ? 70 : 45)) * stepScale), minSteps, maxSteps);
  const duration = clamp(distance * (quick ? 0.35 : 0.65), quick ? 45 : 90, quick ? 140 : 240) * scale;
  const bend = random(-0.14, 0.14) * distance;
  const base = duration / steps;
  const minWait = scale < 0.2 ? 0 : 1;
  const points: PointerPoint[] = [];
  for (let i = 1; i <= steps; i++) {
    const point = curvePoint(from, to, i / steps, bend);
    const last = i === steps;
    points.push({
      x: last ? to.x : point.x + jitter(0.7),
      y: last ? to.y : point.y + jitter(0.7),
      wait: last
        ? clamp(Math.round(random(quick ? 18 : 35, quick ? 55 : 105) * scale), minWait, 500)
        : clamp(Math.round(base * random(0.75, 1.3)), minWait, 500),
    });
  }
  return { points, press: points.length - 1 };
}

function dragPath(from: Point, to: Point, animated: boolean, quick: boolean, speed = 3) {
  if (!animated) return [{ x: to.x, y: to.y, wait: 0 }] as PointerPoint[];
  const scale = quick ? Math.min(1, animationScale(speed)) : animationScale(speed);
  const stepScale = Math.min(1, Math.sqrt(scale));
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const minSteps =
    scale < 0.04 ? 2 : quick ? (scale < 1 ? 3 : 5) : scale < 0.2 ? 3 : scale < 1 ? 4 : 9;
  const maxSteps = Math.max(minSteps, Math.round((quick ? 12 : 22) * stepScale));
  const steps = clamp(Math.round((distance / (quick ? 30 : 20)) * stepScale), minSteps, maxSteps);
  const duration =
    clamp(
      distance * (quick ? 0.5 : 0.92) + random(quick ? 40 : 80, quick ? 90 : 190),
      quick ? 110 : 190,
      quick ? 230 : 520,
    ) * scale;
  const bend = random(-1, 1) * distance * random(0.06, 0.18);
  const base = duration / steps;
  const minWait = scale < 0.2 ? 0 : 1;
  const pauseAt = scale >= 0.2 && Math.random() < 0.24 ? Math.floor(random(1, steps)) : -1;
  const points: PointerPoint[] = [];
  for (let i = 1; i <= steps; i++) {
    const point = curvePoint(from, to, i / steps, bend);
    const last = i === steps;
    let wait = Math.max(minWait, Math.round(base * random(0.7, 1.35)));
    if (i === pauseAt) wait += Math.round(random(20, 60) * scale);
    if (last) wait = Math.max(minWait, Math.round(random(quick ? 8 : 15, quick ? 25 : 45) * scale));
    points.push({
      x: last ? to.x : point.x + jitter(quick ? 0.4 : 0.8),
      y: last ? to.y : point.y + jitter(quick ? 0.4 : 0.8),
      wait: Math.min(500, wait),
    });
  }
  return points;
}

function buildPath(
  to: Point,
  animated: boolean,
  quick: boolean,
  kind: "drag" | "click",
  dragTo?: Point,
  speed = 3,
): Drag {
  const hover = hoverPath(to, animated, quick, speed);
  const points = [...hover.points];
  if (kind === "drag" && dragTo) points.push(...dragPath(to, dragTo, animated, quick, speed));
  const scale = quick ? Math.min(1, animationScale(speed)) : animationScale(speed);
  const minHold = scale < 0.2 ? 0 : 1;
  return {
    target: "pointer",
    token: crypto.randomUUID(),
    kind,
    press: hover.press,
    hold: animated
      ? clamp(Math.round(random(quick ? 18 : 40, quick ? 45 : 110) * scale), minHold, 500)
      : 0,
    points,
  };
}

async function request(payload: Drag, signal: AbortSignal) {
  const send = (body: Drag) => chrome.runtime.sendMessage(body);
  const cancel = () => void send({ target: "pointer", token: payload.token, points: [] }).catch(() => {});
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const answer = await send(payload);
    signal.throwIfAborted();
    if (!answer?.ok) throw Error(answer?.error ?? "Pointer unavailable");
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export type GesturePlan = {
  duration: number;
  play: (signal: AbortSignal) => Promise<void>;
};

export function prepareGesture(
  area: Surface,
  move: Move,
  animated: boolean,
  quick = false,
  speed = 3,
): GesturePlan {
  const from = squarePoint(area, move.from);
  const to = squarePoint(area, move.to);
  const payload = buildPath(from, animated, quick, "drag", to, speed);
  const duration =
    (payload.hold ?? 0) + payload.points.reduce((total, point) => total + (point.wait ?? 0), 0);
  return {
    duration,
    play: async (signal) => {
      await request(payload, signal);
      cursor = to;
    },
  };
}

export async function gesture(
  area: Surface,
  move: Move,
  animated: boolean,
  signal: AbortSignal,
  quick = false,
  speed = 3,
) {
  await prepareGesture(area, move, animated, quick, speed).play(signal);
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

export async function choosePiece(
  button: HTMLElement,
  signal: AbortSignal,
  animated = true,
  quick = false,
  speed = 3,
) {
  const point = elementPoint(button.getBoundingClientRect());
  await request(buildPath(point, animated, quick, "click", undefined, speed), signal);
  cursor = point;
}

function hittable(button: HTMLElement, point: Point) {
  if (point.x < 0 || point.y < 0 || point.x > window.innerWidth || point.y > window.innerHeight)
    return false;
  const hit = document.elementFromPoint(point.x, point.y);
  return !!hit && (hit === button || button.contains(hit));
}

function clickTarget(button: HTMLElement): Point | null {
  let rect = button.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  if (
    rect.top < 0 ||
    rect.bottom > window.innerHeight ||
    rect.left < 0 ||
    rect.right > window.innerWidth
  ) {
    button.scrollIntoView({ block: "nearest", inline: "nearest" });
    rect = button.getBoundingClientRect();
  }
  const sample = elementPoint(rect);
  if (hittable(button, sample)) return sample;
  const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  if (hittable(button, center)) return center;
  return null;
}

export async function clickElement(
  button: HTMLElement,
  animated: boolean,
  signal: AbortSignal,
  speed = 3,
) {
  if (!button.getClientRects().length) {
    button.click();
    return;
  }
  const point = clickTarget(button);
  if (!point) {
    button.click();
    return;
  }
  let clicked = false;
  const onClick = (event: MouseEvent) => {
    if (event.target instanceof Node && (event.target === button || button.contains(event.target)))
      clicked = true;
  };
  window.addEventListener("click", onClick, { capture: true });
  try {
    await request(buildPath(point, animated, false, "click", undefined, speed), signal);
    cursor = point;
  } catch (error) {
    if (signal.aborted) throw error;
  } finally {
    window.removeEventListener("click", onClick, { capture: true });
  }
  if (
    !clicked &&
    !signal.aborted &&
    button.isConnected &&
    button.checkVisibility({ checkVisibilityCSS: true }) &&
    button.getClientRects().length > 0 &&
    !button.matches(":disabled,[aria-disabled=true],[data-disabled=true],[data-loading=true]")
  ) {
    button.click();
  }
}
