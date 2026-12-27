export const engines = {
  "lozza-2": { name: "Lozza 2", elo: 2554, url: "lozza-worker.js?v=2", identity: /^id name Lozza 2\.0\b/ },
  "lozza-5": { name: "Lozza 5", elo: 3071, url: "lozza-worker.js?v=5", identity: /^id name Lozza 5\b/ },
  "stockfish-10": {
    name: "Stockfish 10",
    elo: 3447,
    url: "stockfish-10/stockfish.js",
    identity: /^id name Stockfish(?:\.js)? 10\b/,
  },
  "stockfish-19": {
    name: "Stockfish 19 Lite",
    elo: 3792,
    url: "stockfish.js",
    identity: /^id name Stockfish 19\b/,
  },
};
export type EngineId = keyof typeof engines;
export const evaluator: EngineId = "stockfish-19";

export function getEngine(input: unknown) {
  const id: EngineId =
    typeof input === "string" && Object.hasOwn(engines, input) ? (input as EngineId) : "lozza-2";
  return { id, ...engines[id] };
}
