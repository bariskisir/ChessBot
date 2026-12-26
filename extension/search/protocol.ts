import type { Settings } from "../preferences/schema";

export interface Variation {
  depth: number;
  score: number;
  mate: number | null;
  moves: string[];
  nodes: number;
}
export interface Analysis {
  fen: string;
  bestMove: string;
  variations: Variation[];
  timeLimited?: boolean;
}
export interface EngineRequest {
  target: "background" | "engine";
  action: "analyze" | "stop";
  owner: string;
  fen: string;
  settings: Settings;
  deadline?: number;
}
export type EngineResponse = { result: Analysis } | { error: string };

export function parseInfo(line: string, fen: string) {
  const score = /\bscore (cp|mate) (-?\d+)\b/.exec(line);
  const pv = /\bpv (.+)/.exec(line)?.[1]?.trim();
  if (!pv || !score || /\b(lowerbound|upperbound)\b/.test(line)) return null;
  const nodes = Number(/\bnodes (\d+)/.exec(line)?.[1] ?? 0);
  const cp = score[1] === "cp";
  if (cp && nodes <= 1 && /\bseldepth 0\b/.test(line)) return null;
  const value = Number(score[2]) * (fen.split(" ")[1] === "b" ? -1 : 1);
  const variation: Variation = {
    nodes,
    score: cp ? value / 100 : 0,
    mate: cp ? null : value,
    depth: Number(/\bdepth (\d+)/.exec(line)?.[1] ?? 0),
    moves: pv.split(/\s+/),
  };
  return { index: Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1) - 1, variation };
}
