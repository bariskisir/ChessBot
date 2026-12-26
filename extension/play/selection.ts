import { Chess, type Move } from "chess.js";
import { query } from "../platform/messages";
import { evaluator } from "../search/catalog";
import type { Settings } from "../preferences/schema";
import type { Variation } from "../search/protocol";

export type Choice = { move: Move; risk: boolean };
export function rank(lines: Variation[], sign: number) {
  const candidates = lines.filter((l) => l.moves.length && l.mate === null && sign * l.score >= 0);
  const center = candidates.reduce((s, l) => s + l.score, 0) / Math.max(1, candidates.length);
  return candidates.sort((a, b) => Math.abs(center - a.score) - Math.abs(center - b.score));
}
export function mate(lines: Variation[], sign: number) {
  return lines.filter((l) => (l.mate ?? 0) * sign > 0).sort((a, b) => sign * (a.mate! - b.mate!))[0]
    ?.moves[0];
}
export function power(line: Variation, sign: number) {
  return sign * (line.mate === null ? line.score : Math.sign(line.mate) * 100);
}
export async function select(
  fen: string,
  p: Settings,
  parent: AbortSignal,
  deadline: (() => number | undefined) | undefined,
  publish: (line: Variation) => void,
): Promise<Choice> {
  parent.throwIfAborted();
  const game = new Chess(fen),
    sign = game.turn() === "w" ? 1 : -1;
  const legal = game.moves({ verbose: true });
  const byCode = new Map(legal.map((m) => [m.lan, m]));
  const instant = legal.find((m) => m.san.endsWith("#"));
  const rescue = instant ?? legal[0];
  if (!rescue) throw Error("No legal moves");
  let selected = rescue;
  const local = new AbortController();
  const signal = AbortSignal.any([parent, local.signal]);
  let until = deadline?.();
  const searchEnd = () => {
    until = deadline?.() ?? until;
    return until === undefined ? undefined : Math.max(Date.now() + 1, until - 100);
  };
  const verify = { ...p, depth: Math.max(15, p.depth), lines: 1, engine: evaluator };
  const inspect = async (position: string, end = searchEnd()) =>
    (await query(position, verify, signal, end)).variations[0];
  const check = async (move: Move) => {
    const next = new Chess(move.after);
    if (next.isCheckmate()) return 100;
    if (next.isDraw()) return 0;
    const line = await inspect(move.after);
    if (!line || (line.depth < verify.depth && line.mate === null)) return null;
    return power(line, sign);
  };
  const calculate = async (): Promise<Choice> => {
    const limit = searchEnd();
    let score: Variation | undefined;
    if (limit !== undefined || p.engine !== evaluator || p.depth < 15) {
      const now = Date.now();
      const end =
        limit === undefined
          ? undefined
          : now + Math.min(1000, Math.max(1, Math.floor((limit - now) / 4)));
      score = await inspect(fen, end);
      signal.throwIfAborted();
      if (score) publish(score);
    }
    if (p.averageMove && instant) return { move: instant, risk: false };
    const result = await query(fen, { ...p, lines: p.averageMove ? p.lines : 1 }, signal, searchEnd());
    const main = result.variations[0];
    if (until === undefined && legal.length > 1 && (!main || (main.depth < p.depth && main.mate === null)))
      throw Error("Depth not reached");
    if (p.engine === evaluator && main && (!score || main.depth >= score.depth)) {
      score = main;
      publish(main);
    }
    const best = byCode.get(result.bestMove);
    if (!best && until === undefined) throw Error("Invalid engine move");
    selected = best ?? rescue;
    if (p.averageMove) {
      const win = byCode.get(mate(score ? [...result.variations, score] : result.variations, sign) ?? "");
      if (win) return { move: win, risk: false };
      for (const line of rank(result.variations, sign)) {
        const move = byCode.get(line.moves[0]!);
        if (move && ((await check(move)) ?? -Infinity) >= 0) {
          selected = move;
          break;
        }
      }
    }
    if (score && power(score, sign) >= p.mistakeKeep && Math.random() * 100 < p.mistakeProbability) {
      const alternatives = await query(fen, { ...p, depth: 3, lines: 10 }, signal, searchEnd());
      let weakest = power(score, sign),
        candidate: Move | undefined;
      for (const pv of alternatives.variations) {
        const move = byCode.get(pv.moves[0]!);
        if (!move || move === best || move.san.endsWith("#")) continue;
        const value = await check(move);
        if (value !== null && value >= p.mistakeKeep && value < weakest) {
          weakest = value;
          candidate = move;
        }
      }
      if (candidate) return { move: candidate, risk: true };
    }
    return { move: selected, risk: false };
  };
  if (!deadline) return calculate();
  if (until !== undefined && Date.now() >= until) return { move: selected, risk: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const expiry = new Promise<Choice>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      const check = () => {
        until = deadline() ?? until;
        const left = until === undefined ? Infinity : until - Date.now();
        if (left <= 0) {
          resolve({ move: selected, risk: false });
          local.abort();
          return;
        }
        timer = setTimeout(check, Math.min(50, left));
      };
      check();
    });
    const choice = await Promise.race([calculate(), expiry]);
    parent.throwIfAborted();
    return choice;
  } finally {
    clearTimeout(timer);
  }
}
