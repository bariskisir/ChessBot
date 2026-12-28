import { Chess, type Move } from "chess.js";
import { query } from "../platform/messages";
import { evaluator } from "../search/catalog";
import type { Settings } from "../preferences/schema";
import type { Variation } from "../search/protocol";
import { EMERGENCY } from "./emergency";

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
const minDrop = 0.2;

function orderCandidates(
  items: { move: Move; score: number }[],
  floor: number,
  maxScore: number,
) {
  const rankBucket = (s: number) => (s >= floor && s <= maxScore ? 0 : s < floor ? 1 : 2);
  return items.sort((a, b) => {
    const ba = rankBucket(a.score);
    const bb = rankBucket(b.score);
    if (ba !== bb) return ba - bb;
    if (ba === 0) return a.score - b.score;
    if (ba === 1) return b.score - a.score;
    return a.score - b.score;
  });
}

function shuffle<T>(items: T[]) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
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
  let chosen: Choice | null = null;
  const local = new AbortController();
  const signal = AbortSignal.any([parent, local.signal]);
  let until = deadline?.();
  const searchEnd = () => {
    until = deadline?.() ?? until;
    return until === undefined
      ? undefined
      : Math.max(Date.now() + 1, until - EMERGENCY.searchCutoffMs);
  };
  const verify = { ...p, depth: Math.max(15, p.depth), lines: 1, engine: evaluator };
  const inspect = async (position: string, end = searchEnd(), depth = verify.depth) =>
    (await query(position, { ...verify, depth }, signal, end)).variations[0];
  const check = async (move: Move) => {
    const next = new Chess(move.after);
    if (next.isCheckmate()) return 100;
    if (next.isDraw()) return 0;
    const line = await inspect(move.after);
    if (!line || (line.depth < verify.depth && line.mate === null)) return null;
    return power(line, sign);
  };
  const verifyMistake = async (move: Move, end = searchEnd()) => {
    const next = new Chess(move.after);
    if (next.isCheckmate()) return { value: 100, exact: true };
    if (next.isDraw()) return { value: 0, exact: true };
    const line = await inspect(move.after, end);
    if (!line) return null;
    if (line.mate !== null || line.depth >= verify.depth)
      return { value: power(line, sign), exact: true };
    if (until !== undefined && line.depth >= Math.min(12, verify.depth))
      return { value: power(line, sign), exact: false };
    return null;
  };
  const findMistake = async (baselineScore: Variation, best: Move | undefined) => {
    const baseline = power(baselineScore, sign);
    const floor = p.mistakeKeep;
    const maxScore = baseline - minDrop;
    if (maxScore < floor) return null;
    const endAll = searchEnd();
    const now = Date.now();
    if (endAll !== undefined && endAll - now < EMERGENCY.mistakeMinMs) return null;
    const screenEnd =
      endAll === undefined ? undefined : now + Math.min(450, Math.floor((endAll - now) * 0.35));
    const bestEvalMove = baselineScore.moves[0];
    const pool = shuffle(
      legal.filter(
        (move) => move !== best && move.lan !== bestEvalMove && !move.san.endsWith("#"),
      ),
    );
    const screened: { move: Move; score: number }[] = [];
    for (const move of pool) {
      signal.throwIfAborted();
      if (screenEnd !== undefined && Date.now() >= screenEnd) break;
      const next = new Chess(move.after);
      if (next.isCheckmate()) continue;
      let estimate: number | null = null;
      if (next.isDraw()) {
        if (floor > 0) continue;
        estimate = 0;
      } else {
        const line = await inspect(move.after, screenEnd, 3);
        if (line) estimate = power(line, sign);
      }
      if (estimate !== null && estimate >= floor - 1.5 && estimate < baseline)
        screened.push({ move, score: estimate });
    }
    const candidates = orderCandidates(screened, floor, maxScore);
    let weakest = Infinity;
    let verified = 0;
    for (const item of candidates) {
      signal.throwIfAborted();
      if (verified >= 4) break;
      if (chosen && weakest <= floor + 0.5) break;
      if (chosen && (item.score > weakest + 0.5 || item.score < floor - 0.8)) continue;
      const budgetEnd = searchEnd();
      let moveEnd = budgetEnd;
      if (budgetEnd !== undefined) {
        const left = budgetEnd - Date.now();
        if (left < EMERGENCY.mistakeVerifyMinMs) break;
        const slots = Math.min(4 - verified, 3);
        moveEnd = Math.min(budgetEnd, Date.now() + Math.max(350, Math.floor(left / slots)));
      }
      verified++;
      const checked = await verifyMistake(item.move, moveEnd);
      if (!checked) continue;
      const minAllowed = checked.exact ? floor : floor + 0.25;
      if (checked.value >= minAllowed && checked.value <= maxScore && checked.value < weakest) {
        weakest = checked.value;
        chosen = { move: item.move, risk: true };
      }
    }
    return chosen;
  };
  const calculate = async (): Promise<Choice> => {
    const limit = searchEnd();
    let score: Variation | undefined;
    if (limit !== undefined || p.engine !== evaluator || p.depth < 15) {
      const now = Date.now();
      const end =
        limit === undefined
          ? undefined
          : now + Math.min(EMERGENCY.evalMaxMs, Math.max(1, Math.floor((limit - now) / 4)));
      score = await inspect(fen, end);
      signal.throwIfAborted();
      if (score) publish(score);
    }
    if (p.averageMove && instant) return { move: instant, risk: false };
    const roll = p.mistakeProbability > 0 && Math.random() * 100 < p.mistakeProbability;
    const eligible = (line: Variation | undefined) =>
      !!line && power(line, sign) >= p.mistakeKeep + minDrop;
    const skipAverage = roll && eligible(score);
    const result = await query(
      fen,
      { ...p, lines: p.averageMove && !skipAverage ? p.lines : 1 },
      signal,
      searchEnd(),
    );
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
    if (roll && eligible(score)) {
      const mistake = await findMistake(score!, best);
      if (mistake) return mistake;
    }
    if (p.averageMove) {
      const win = byCode.get(mate(score ? [...result.variations, score] : result.variations, sign) ?? "");
      if (win) return { move: win, risk: false };
      if (!skipAverage) {
        for (const line of rank(result.variations, sign)) {
          const move = byCode.get(line.moves[0]!);
          if (move && ((await check(move)) ?? -Infinity) >= 0) {
            selected = move;
            break;
          }
        }
      }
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
          resolve(chosen ?? { move: selected, risk: false });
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
