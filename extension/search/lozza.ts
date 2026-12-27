import { Chess } from "chess.js";

declare let lozzaHost: number;
declare const HOST_CONSOLE: number, UCI_FMT: number, MINMATE: number, MATE: number;
declare function formatMove(n: number, fmt: number): string;
declare const lozza: {
  board: { mvFmt: number; formatMove?: typeof formatMove };
  rootNode: { getNextMove: () => number };
  uci: { post: (s: string) => void; silent?: number };
};

const port = self as unknown as DedicatedWorkerGlobalScope;
const source = new URL(port.location.href).searchParams.get("v");
if (source !== "2" && source !== "5") throw Error("Unsupported engine");
port.importScripts("lozza-" + source + ".js");
lozzaHost = HOST_CONSOLE;
const dispatch = port.onmessage!.bind(port);
const emit = port.postMessage.bind(port);
const original = lozza.rootNode.getNextMove.bind(lozza.rootNode);
const unavailable = new Set<string>();
let requested = 1;
let fen = "";
let capture: ((s: string) => void) | undefined;

lozza.rootNode.getNextMove = () => {
  for (;;) {
    const next = original();
    if (!next) return next;
    const name = lozza.board.formatMove?.(next, UCI_FMT) ?? formatMove(next, UCI_FMT);
    if (!unavailable.has(name)) return next;
  }
};
function command(data: string) {
  lozza.board.mvFmt = UCI_FMT;
  dispatch(new MessageEvent("message", { data }));
}
function route(s: unknown) {
  if (capture && typeof s === "string") capture(s);
  else emit(s);
}
port.postMessage = route;
lozza.uci.post = (s) => {
  if (!lozza.uci.silent) route(s);
};

function adapt(s: string) {
  return s.replaceAll("#", "").replace(/score (mate|cp) (-?\d+)/, (_, kind, digits) => {
    const value = Number(digits);
    if (kind === "mate") return "score mate " + (value >= 0 ? value + 1 : value);
    if (Math.abs(value) < MINMATE || Math.abs(value) > MATE) return "score cp " + value;
    return "score mate " + Math.sign(value) * Math.max(1, Math.ceil((MATE - Math.abs(value)) / 2));
  });
}

function pass(go: string, rank: number) {
  let best = "",
    scored = false,
    score = "score cp 0";
  capture = (raw) => {
    const line = adapt(raw);
    if (line.startsWith("bestmove ")) best = line.split(/\s+/)[1] ?? "";
    score = /\bscore (?:cp|mate) -?\d+/.exec(line)?.[0] ?? score;
    if (/\bpv [a-h]\d[a-h]\d/.test(line) && line.includes("score ")) {
      scored = true;
      emit("info multipv " + rank + " " + line.slice(5));
    } else if (line.startsWith("info ")) emit(line);
  };
  try {
    command(go);
  } finally {
    capture = undefined;
  }
  if (!scored && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(best))
    emit(`info multipv ${rank} depth 1 ${score} pv ${best}`);
  return best;
}

function run(go: string) {
  const legal = new Chess(fen).moves({ verbose: true });
  const choices = new Set(legal.map((m) => m.lan));
  const time = Number(/movetime (\d+)/.exec(go)?.[1] ?? 0);
  const end = time ? Date.now() + time : Infinity;
  const count = Math.min(requested, choices.size);
  unavailable.clear();
  for (let rank = 1; rank <= count; rank++) {
    if (rank > 1) {
      if (Date.now() >= end) break;
      command("ucinewgame");
    }
    command("position fen " + fen);
    const remaining = end - Date.now();
    if (rank > 1 && remaining <= 0) break;
    const quota = Math.max(1, Math.floor(remaining / (count - rank + 1)));
    const move = pass(time ? go.replace(/movetime \d+/, "movetime " + quota) : go, rank);
    if (!choices.delete(move)) break;
    unavailable.add(move);
  }
  const first = unavailable.values().next().value;
  unavailable.clear();
  emit("bestmove " + (first ?? legal.find((m) => m.san.endsWith("#"))?.lan ?? legal[0]?.lan ?? "0000"));
}
port.onmessage = ({ data }: MessageEvent<string>) => {
  if (data.startsWith("position fen ")) fen = data.slice(13);
  else if (data.startsWith("setoption name MultiPV")) requested = Number(data.split(" ").at(-1));
  else if (data.startsWith("go ")) run(data);
  else command(data);
};
