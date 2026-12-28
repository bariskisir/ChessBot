import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess, type Move } from "chess.js";
import { normalizeSettings, DEFAULT_SETTINGS, type Settings } from "../extension/preferences/schema";
import { parseInfo, type Variation } from "../extension/search/protocol";
import { rank, mate, power, select } from "../extension/play/selection";
import { firstTurn, milliseconds, control, forecast } from "../extension/play/budget";
import { applyEmergencyDelay, applyEmergencyGesture, isEmergency, safeRemaining } from "../extension/play/emergency";
import { rows, legalHistory, placement, start, advance } from "../extension/sites/notation";
import { grid } from "../extension/sites/surface";
import { longest } from "../extension/sites/arena";
import { pause } from "../extension/platform/messages";
import { humanFactor, moveSpeed, randomTarget } from "../extension/play/humanize";
import { animationScale, prepareGesture } from "../extension/sites/gesture";
import type { Surface } from "../extension/sites/surface";

test("A missing preference set enables Humanize and preserves the playing defaults", () => {
  const p = normalizeSettings({});
  assert.deepEqual(p, DEFAULT_SETTINGS);
  assert.deepEqual(
    [p.humanize, p.dynamicSpeed, p.autoPlay, p.dynamicDelay, p.autoNewMatch, p.averageMove, p.autoRematch],
    [true, false, true, true, true, true, false],
  );
  assert.deepEqual(
    [p.engine, p.depth, p.lines, p.animationSpeed, p.mistakeProbability, p.mistakeKeep, p.autoPlayDelay],
    ["lozza-2", 7, 10, 3, 25, 2, 2500],
  );
  assert.equal(normalizeSettings({ animateMoves: false }).humanize, true);
  assert.equal(normalizeSettings({ humanize: false }).humanize, false);
});
test("Only local engines and finite stepped settings are accepted", () => {
  for (const engine of ["__proto__", "constructor", "https://example.com", false, null]) {
    assert.equal(normalizeSettings({ engine }).engine, "lozza-2");
  }
  const p = normalizeSettings({
    depth: 99,
    lines: -18,
    animationSpeed: 99,
    autoPlayDelay: 151,
    mistakeProbability: Infinity,
    mistakeKeep: 1.28,
    autoPlay: "false",
    panelPos: { top: "url(test)", left: "-40px" },
  });
  assert.deepEqual(
    [p.depth, p.lines, p.animationSpeed, p.autoPlayDelay, p.mistakeProbability, p.mistakeKeep, p.autoPlay],
    [30, 1, 10, 0, 25, 1.5, true],
  );
  assert.equal(normalizeSettings({ animationSpeed: 0 }).animationSpeed, 1);
  assert.equal(normalizeSettings({ animationSpeed: 6.4 }).animationSpeed, 6);
  assert.deepEqual(p.panelPos, { top: "10px", left: "10px" });
});
test("Scores use White's perspective for either side, including mates", () => {
  const game = new Chess();
  const text = "info multipv 3 depth 12 score cp -32 nodes 801 pv e7e5 g1f3";
  assert.equal(parseInfo(text, start)?.variation.score, -0.32);
  game.move("e4");
  const parsed = parseInfo(text, game.fen());
  assert.equal(parsed?.index, 2);
  assert.equal(parsed?.variation.score, 0.32);
  assert.equal(parseInfo("info depth 6 score mate 3 pv a2a1q", game.fen())?.variation.mate, -3);
});
test("Unsearched moves and bounds never become an evaluation", () => {
  for (const extra of ["lowerbound", "upperbound", "seldepth 0 nodes 1"]) {
    assert.equal(parseInfo("info depth 1 score cp 0 " + extra + " pv a2a4", start), null);
  }
  assert.equal(parseInfo("info depth 1 score cp 0 nodes 8 pv a2a4", start)?.variation.score, 0);
});
function line(move: string, score: number, win: number | null = null): Variation {
  return { depth: 15, nodes: 100, moves: [move], mate: win, score };
}
test("Both colors take the shortest winning continuation", () => {
  const lines = [line("a", 0, -4), line("b", 0, 1), line("c", 0, -2), line("d", 0, 5)];
  assert.equal(mate(lines, 1), "b");
  assert.equal(mate(lines, -1), "c");
  assert.equal(power(lines[2]!, -1), 100);
});
test("Mean quality considers only non-losing scored lines", () => {
  const lines = [line("a", 4), line("b", 2), line("c", 0), line("d", -12)];
  assert.equal(rank(lines, 1)[0]?.moves[0], "b");
  assert.deepEqual(
    rank(lines, -1).map((x) => x.moves[0]),
    ["c", "d"],
  );
});
test("Clock parsing handles fractions, hours and malformed values", () => {
  assert.equal(milliseconds("0:01,24"), 1240);
  assert.equal(milliseconds("1:00:03"), 3603000);
  assert.equal(milliseconds("1:62"), null);
  assert.equal(milliseconds("9 days"), null);
  assert.deepEqual(control("½+1"), { initial: 30000, bonus: 1000 });
  assert.deepEqual(control("5 | 3"), { initial: 300000, bonus: 3000 });
});
test("Increment and emergency clock change the turn budget", () => {
  const clock = { initial: 60000, left: 60000, bonus: 0, running: true };
  const base = forecast(start, clock);
  assert.ok(base.search > 0 && base.search < 1200);
  assert.ok(forecast(start, { ...clock, bonus: 1000 }).search > base.search);
  const low = forecast(start, { ...clock, left: 750 });
  assert.equal(low.delay, 0);
  assert.equal(low.emergency, true);
  assert.ok(low.search <= 150);
  assert.equal(forecast(start, { ...clock, left: 150 }).search, 0);
  assert.equal(isEmergency(clock), false);
  assert.equal(isEmergency({ left: 5000 }), true);
  assert.equal(isEmergency({ left: 5001 }), false);
  assert.equal(forecast(start, { initial: 600000, left: 5000, bonus: 0, running: true }).emergency, true);
  assert.equal(forecast(start, { initial: 600000, left: 5001, bonus: 0, running: true }).emergency, false);
  assert.equal(applyEmergencyDelay({ left: 5000 }, 2500), 0);
  assert.equal(applyEmergencyDelay({ left: 5001 }, 2500), 2500);
  assert.equal(safeRemaining(1000, 100), 300);
  assert.equal(safeRemaining(500, 0), 0);
  assert.deepEqual(applyEmergencyGesture({ humanize: true }, { left: 5000 }, 3), { quick: true, speed: 10 });
  assert.deepEqual(applyEmergencyGesture({ humanize: true }, { left: 5001 }, 3), { quick: false, speed: 3 });
  assert.deepEqual(applyEmergencyGesture({ humanize: false }, { left: 1000 }, 3), { quick: false, speed: 3 });
  assert.deepEqual(applyEmergencyGesture({ humanize: true }, null, 3), { quick: false, speed: 3 });
});
test("Opening delay is skipped once for each side", () => {
  const chess = new Chess();
  assert.ok(firstTurn(chess.fen()));
  chess.move("e4");
  assert.ok(firstTurn(chess.fen()));
  chess.move("c5");
  assert.ok(!firstTurn(chess.fen()));
  assert.ok(!firstTurn("7k/8/8/8/8/8/3K4/8 w - - 0 1"));
});
test("Notation follows visible pieces and localized symbols", () => {
  const game = new Chess();
  for (const move of ["Nf3", "Nc6", "g3", "e5", "Bg2"]) game.move(move);
  const board = placement(game.fen());
  assert.equal(legalHistory(["Af3", "Ac6", "g3", "e5", "Fg2"], board), game.fen());
  assert.equal(legalHistory(["Nf3", "Nc6"], board), null);
  assert.equal(legalHistory(["Nf3", "Nf3"], board), null);
});
test("Known round reconstructs hidden history and retains castling rights", () => {
  const chess = new Chess();
  chess.move("d4");
  chess.move("d5");
  assert.equal(advance(start, placement(chess.fen())), chess.fen());
  assert.equal(
    rows(
      new Map([
        ["g2", "K"],
        ["h8", "k"],
      ]),
    ),
    "7k/8/8/8/8/8/6K1/8",
  );
});
test("Board orientation mirrors file and rank together", () => {
  assert.deepEqual(grid("h1", false), { col: 7, row: 7 });
  assert.deepEqual(grid("h1", true), { col: 0, row: 0 });
  assert.deepEqual(grid("d5", true), { col: 4, row: 4 });
});
test("Arena selection requires a public, active standard game in the matching class", () => {
  const event = {
    id: "alpha",
    legacyId: "11",
    timeClass: "TIME_CLASS_BLITZ",
    startsAt: new Date(0).toISOString(),
    endsAt: new Date(50000).toISOString(),
    type: "TOURNAMENT_TYPE_ARENA",
    status: "TOURNAMENT_STATUS_IN_PROGRESS",
    variant: "VARIANT_CHESS",
    joinable: true,
  };
  const longer = { ...event, id: "beta", legacyId: "12", endsAt: new Date(90000).toISOString() };
  assert.equal(longest([event, longer], null, 100)?.id, "beta");
  assert.equal(longest([event, longer], longest([longer], null, 100), 100)?.id, "alpha");
  for (const override of [
    { private: true },
    { proctor: true },
    { joinable: false },
    { timeClass: "rapid" },
    { variant: "x" },
    { startsAt: "invalid" },
    { legacyId: "../../x" },
  ]) {
    assert.equal(longest([event, { ...longer, ...override }], null, 100)?.id, "alpha");
  }
});
test("Humanized pacing stays bounded while varying delay and pace", () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const factors = Array.from({ length: 32 }, () => humanFactor(random));
  assert.ok(factors.every((factor) => factor >= 0.55 && factor <= 1.7));
  assert.ok(new Set(factors).size > 8);
  assert.equal(randomTarget(0, true, random), 0);
  assert.equal(randomTarget(2500, false, () => 0), 0);
  assert.equal(randomTarget(2500, false, () => 0.9999), 2500);
  for (let i = 0; i < 64; i++) {
    const target = randomTarget(2500, true, random);
    assert.ok(target >= 350 && target <= 2500);
    const early = randomTarget(120000, true, random, 0);
    assert.ok(early >= 400 && early <= 500);
  }
  assert.ok(randomTarget(120000, true, random, 1) > 1000);
  assert.equal(moveSpeed(7, false, random), 7);
  assert.equal(moveSpeed(7, true, () => 0), 1);
  assert.equal(moveSpeed(7, true, () => 0.9999), 10);
  const speeds = Array.from({ length: 64 }, () => moveSpeed(3, true, random));
  assert.ok(speeds.every((value) => Number.isInteger(value) && value >= 1 && value <= 10));
  assert.ok(new Set(speeds).size > 5);
});
test("Prepared moves report their board animation duration and respect animation speed", () => {
  const area = {
    board: { getBoundingClientRect: () => ({ x: 0, y: 0, width: 640, height: 640 }) },
    flipped: false,
  } as unknown as Surface;
  const move = { from: "e2", to: "e4" } as Move;
  const across = { from: "a1", to: "h8" } as Move;
  const animated = prepareGesture(area, move, true, false);
  const instant = prepareGesture(area, move, false, false);
  assert.ok(Number.isFinite(animated.duration) && animated.duration > 0);
  assert.equal(instant.duration, 0);
  assert.equal(animationScale(1), Math.pow(1.35, 2));
  assert.equal(animationScale(2), 1.35);
  assert.equal(animationScale(3), 1);
  for (let speed = 1; speed < 10; speed++) {
    assert.ok(animationScale(speed) > animationScale(speed + 1));
  }
  assert.ok(animationScale(10) > 0 && animationScale(10) < 0.02);
  const average = (target: Move, speed: number) =>
    Array.from({ length: 24 }, () => prepareGesture(area, target, true, false, speed).duration).reduce(
      (sum, value) => sum + value,
      0,
    ) / 24;
  const slow = average(move, 1);
  const normal = average(move, 3);
  const quick = average(move, 7);
  const faster = average(move, 9);
  const fastest = average(move, 10);
  const longestFast = average(across, 10);
  assert.ok(slow > normal && normal > quick && quick > faster && faster > fastest);
  assert.ok(normal > 350 && fastest > 0 && fastest < 12 && longestFast < 15);
});
test("A short turn publishes Stockfish evaluation before Lozza chooses its move", async () => {
  const start = new Chess().fen();
  const until = Date.now() + 600;
  const deadlines: number[] = [];
  const events: string[] = [];
  const runtime = {
    sendMessage: async (request: {
      target?: string;
      action?: string;
      deadline?: number;
      settings?: { engine?: string };
    }) => {
      if (request.target === "background" && request.action === "analyze") {
        if (request.deadline !== undefined) deadlines.push(request.deadline);
        events.push(request.settings?.engine ?? "");
        const wait = Math.max(0, (request.deadline ?? Date.now()) - Date.now()) + 10;
        await new Promise((resolve) => setTimeout(resolve, wait));
        return {
          result: {
            fen: start,
            bestMove: request.settings?.engine === "stockfish-19" ? "d2d4" : "e2e4",
            variations: [
              { depth: 7, score: 0.2, mate: null, moves: ["e2e4", "e7e5"], nodes: 100 },
            ],
          },
        };
      }
      return { stopped: true };
    },
  };
  Object.assign(globalThis, { chrome: { runtime } });
  try {
    const choice = await select(
      start,
      { ...DEFAULT_SETTINGS, averageMove: false, mistakeProbability: 0 },
      new AbortController().signal,
      () => until,
      (line) => events.push(String(line.score)),
    );
    assert.equal(choice.move.san, "e4");
    assert.deepEqual(events, ["stockfish-19", "0.2", "lozza-2"]);
    assert.equal(deadlines.length, 2);
    assert.ok(deadlines[0]! <= until - 375);
    assert.equal(deadlines[1], until - 100);
  } finally {
    delete (globalThis as { chrome?: unknown }).chrome;
  }
});
test("A late clock cuts off pending verification and preserves the Lozza move", { timeout: 2000 }, async () => {
  const fen = new Chess().fen();
  let until: number | undefined;
  const events: string[] = [];
  const runtime = {
    sendMessage: async (request: { action: string; fen: string; settings: Settings }) => {
      if (request.action === "stop") {
        events.push("stop");
        return { stopped: true };
      }
      events.push(request.settings.engine);
      if (request.fen !== fen) {
        until = Date.now();
        return new Promise(() => {});
      }
      return {
        result: {
          fen,
          bestMove: "e2e4",
          variations: [{ depth: 15, score: 0.3, mate: null, moves: ["e2e4"], nodes: 100 }],
        },
      };
    },
  };
  Object.assign(globalThis, { chrome: { runtime } });
  try {
    const choice = await select(
      fen,
      { ...DEFAULT_SETTINGS, engine: "lozza-5", mistakeProbability: 0 },
      new AbortController().signal,
      () => until,
      (line) => events.push(String(line.score)),
    );
    assert.equal(choice.move.lan, "e2e4");
    assert.deepEqual(events, ["stockfish-19", "0.3", "lozza-5", "stockfish-19", "stop"]);
  } finally {
    delete (globalThis as { chrome?: unknown }).chrome;
  }
});
test("Mistake picks the weakest verified move at or above Keep Eval and rejects deeper blunders", async () => {
  const fen = "7k/5p2/6p1/8/8/6P1/5P2/6K1 w - - 0 1";
  const moves = new Map(new Chess(fen).moves({ verbose: true }).map((m) => [m.after, m.lan]));
  const shallow: Record<string, number> = { g1h2: 2.2, g1g2: 2.8, g1f1: 4.1, g3g4: 4.95 };
  const deep: Record<string, number> = { g1h2: 1.1, g1g2: 2.3, g1f1: 4.0, g3g4: 4.95 };
  const runtime = {
    sendMessage: async (request: { action: string; fen: string; settings: Settings }) => {
      if (request.action === "stop") return { stopped: true };
      if (request.fen === fen) {
        return {
          result: {
            fen,
            bestMove: "g1h1",
            variations: [{ depth: request.settings.depth, score: 5.0, mate: null, moves: ["g1h1"], nodes: 100 }],
          },
        };
      }
      const lan = moves.get(request.fen) ?? "";
      const value = request.settings.depth <= 4 ? (shallow[lan] ?? -1) : (deep[lan] ?? -1);
      return {
        result: {
          fen: request.fen,
          bestMove: "h8g7",
          variations: [{ depth: request.settings.depth, score: value, mate: null, moves: ["h8g7"], nodes: 100 }],
        },
      };
    },
  };
  Object.assign(globalThis, { chrome: { runtime } });
  try {
    const choice = await select(
      fen,
      { ...DEFAULT_SETTINGS, mistakeProbability: 100, mistakeKeep: 2 },
      new AbortController().signal,
      undefined,
      () => {},
    );
    assert.equal(choice.risk, true);
    assert.equal(choice.move.lan, "g1g2");
  } finally {
    delete (globalThis as { chrome?: unknown }).chrome;
  }
});
test("Mistake refuses to play when no verified alternative stays at or above Keep Eval", async () => {
  const fen = "7k/5p2/6p1/8/8/6P1/5P2/6K1 w - - 0 1";
  const moves = new Map(new Chess(fen).moves({ verbose: true }).map((m) => [m.after, m.lan]));
  const runtime = {
    sendMessage: async (request: { action: string; fen: string; settings: Settings }) => {
      if (request.action === "stop") return { stopped: true };
      if (request.fen === fen) {
        return {
          result: {
            fen,
            bestMove: "g1h1",
            variations: [{ depth: request.settings.depth, score: 5.0, mate: null, moves: ["g1h1"], nodes: 100 }],
          },
        };
      }
      const lan = moves.get(request.fen) ?? "";
      const value = request.settings.depth <= 4 && lan === "g1g2" ? 2.4 : 1.7;
      return {
        result: {
          fen: request.fen,
          bestMove: "h8g7",
          variations: [{ depth: request.settings.depth, score: value, mate: null, moves: ["h8g7"], nodes: 100 }],
        },
      };
    },
  };
  Object.assign(globalThis, { chrome: { runtime } });
  try {
    const choice = await select(
      fen,
      { ...DEFAULT_SETTINGS, mistakeProbability: 100, mistakeKeep: 2 },
      new AbortController().signal,
      undefined,
      () => {},
    );
    assert.equal(choice.risk, false);
    assert.equal(choice.move.lan, "g1h1");
  } finally {
    delete (globalThis as { chrome?: unknown }).chrome;
  }
});
test("A deadline after verifying a Keep Eval mistake preserves that mistake", { timeout: 2000 }, async () => {
  const fen = "7k/5p2/6p1/8/8/6P1/5P2/6K1 w - - 0 1";
  const moves = new Map(new Chess(fen).moves({ verbose: true }).map((m) => [m.after, m.lan]));
  let until = Date.now() + 1500;
  let deepChecks = 0;
  const runtime = {
    sendMessage: async (request: { action: string; fen: string; settings: Settings }) => {
      if (request.action === "stop") return { stopped: true };
      if (request.fen === fen) {
        return {
          result: {
            fen,
            bestMove: "g1h1",
            variations: [{ depth: request.settings.depth, score: 5.0, mate: null, moves: ["g1h1"], nodes: 100 }],
          },
        };
      }
      const lan = moves.get(request.fen) ?? "";
      if (request.settings.depth <= 4) {
        const value = lan === "g1g2" ? 2.8 : lan === "g1f1" ? 3.0 : -1;
        return {
          result: {
            fen: request.fen,
            bestMove: "h8g7",
            variations: [{ depth: 3, score: value, mate: null, moves: ["h8g7"], nodes: 100 }],
          },
        };
      }
      if (++deepChecks === 2) {
        until = Date.now();
        return new Promise(() => {});
      }
      return {
        result: {
          fen: request.fen,
          bestMove: "h8g7",
          variations: [{ depth: 15, score: 2.8, mate: null, moves: ["h8g7"], nodes: 100 }],
        },
      };
    },
  };
  Object.assign(globalThis, { chrome: { runtime } });
  try {
    const choice = await select(
      fen,
      { ...DEFAULT_SETTINGS, mistakeProbability: 100, mistakeKeep: 2 },
      new AbortController().signal,
      () => until,
      () => {},
    );
    assert.equal(choice.risk, true);
    assert.equal(choice.move.lan, "g1g2");
  } finally {
    delete (globalThis as { chrome?: unknown }).chrome;
  }
});
test("Stop interrupts pending delay immediately", async () => {
  const controller = new AbortController();
  const request = pause(20000, controller.signal);
  controller.abort();
  await assert.rejects(request, { name: "AbortError" });
  await assert.rejects(pause(50, controller.signal), { name: "AbortError" });
});
