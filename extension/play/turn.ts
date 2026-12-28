import { Chess, type Move } from "chess.js";
import { message, pause } from "../platform/messages";
import type { Settings } from "../preferences/schema";
import type { Snapshot } from "../sites/reader";
import { mark } from "../sites/surface";
import { animationScale, promotion, prepareGesture, choosePiece, type GesturePlan } from "../sites/gesture";
import { forecast, firstTurn, type Clock } from "./budget";
import { applyEmergencyDelay, applyEmergencyGesture, safeRemaining } from "./emergency";
import { humanFactor, moveSpeed, randomTarget } from "./humanize";
import { select } from "./selection";
import type { View } from "./Session";

type Context = {
  snapshot: Snapshot;
  signal: AbortSignal;
  current: () => Snapshot | null;
  prefs: () => Settings;
  render: (data: Partial<View>) => void;
  suggest: (san: string, notice: string) => void;
  clock: () => Clock | null;
  lock: (busy: boolean) => void;
  since: number;
};

async function confirm(ctx: Context, move: Move, planned: GesturePlan, quick: boolean, speed: number) {
  const { snapshot, signal, current } = ctx;
  const deadline = Date.now() + 4500;
  let cutoff = deadline,
    failed = false,
    reason = "",
    nextClick = 0;
  const guard = new AbortController();
  const scope = AbortSignal.any([guard.signal, signal]);
  void planned.play(scope).then(
    () => {
      cutoff = Math.min(deadline, Date.now() + 1500);
    },
    (e) => {
      reason = message(e);
      failed = true;
    },
  );
  try {
    while (Date.now() < cutoff) {
      signal.throwIfAborted();
      if (!snapshot.board.isConnected) return true;
      if (move.promotion) {
        const button = promotion(snapshot, move.promotion);
        if (button) {
          cutoff = deadline;
          if (nextClick <= Date.now()) {
            const currentPrefs = ctx.prefs();
            await choosePiece(button, scope, currentPrefs.humanize, quick, speed);
            nextClick = Date.now() + 400;
          }
          await pause(40, signal);
          continue;
        }
      }
      const fresh = current();
      if (fresh && fresh.key !== snapshot.key) return true;
      if (failed) break;
      await pause(25, signal);
    }
    if (reason) ctx.render({ notice: reason, problem: true });
    return false;
  } finally {
    guard.abort();
  }
}

export async function takeTurn(ctx: Context) {
  const { signal, render, snapshot, current, prefs, clock, since } = ctx;
  const { fen, player, live } = snapshot;
  const game = new Chess(fen);
  if (game.isGameOver()) {
    render({ notice: game.isCheckmate() ? "Checkmate" : "Draw" });
    return;
  }
  if (game.turn() !== player) {
    render({ notice: "Opponent's turn" });
    return;
  }
  const settings = prefs();
  const play = settings.autoPlay && live;
  const paced = settings.humanize ? humanFactor() : 1;
  const baseSpeed = moveSpeed(settings.animationSpeed, settings.dynamicSpeed);
  const plies = (game.moveNumber() - 1) * 2 + (game.turn() === "w" ? 0 : 1);
  const manual = randomTarget(settings.autoPlayDelay, settings.humanize, Math.random, plies / 40);
  const target = (board?: number) => {
    const info = clock(),
      elapsed = Date.now() - since;
    const preferences = prefs();
    const { speed } = applyEmergencyGesture(preferences, info, baseSpeed);
    const reserve = preferences.humanize
      ? Math.max(40, Math.round(480 * Math.min(1.5, animationScale(speed))))
      : 40;
    const spent = board ?? reserve;
    if (!info) {
      if (preferences.dynamicDelay) return { limit: undefined, delay: 0 };
      return { limit: undefined, delay: Math.max(0, manual - elapsed - spent) };
    }
    const plan = forecast(fen, { ...info, left: info.left + (info.running ? elapsed : 0) });
    const safe = Date.now() + safeRemaining(info.left, spent);
    const limit = preferences.dynamicDelay
      ? Math.min(safe, since + plan.search)
      : info.running
        ? safe
        : undefined;
    const delay = preferences.dynamicDelay
      ? plan.delay * paced
      : applyEmergencyDelay(info, manual);
    return { limit, delay: Math.min(delay - elapsed - spent, safeRemaining(info.left, spent)) };
  };
  const limit = play ? () => target().limit : undefined;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) {
      render({ notice: `Retry ${attempt}/3` });
      await pause(1000, signal);
    }
    if (current()?.key !== snapshot.key) return;
    render({ notice: "Thinking…", thinking: true, problem: false });
    const { move, risk } = await select(fen, prefs(), signal, limit, (score) => render({ score }));
    signal.throwIfAborted();
    if (current()?.key !== snapshot.key) return;
    ctx.suggest(move.san, risk ? "Mistake" : prefs().averageMove ? "Average" : "Best");
    if (!play) {
      mark(snapshot, move.lan, risk);
      return;
    }
    const preferences = prefs();
    const { quick, speed } = applyEmergencyGesture(preferences, clock(), baseSpeed);
    const planned = prepareGesture(
      snapshot,
      move,
      preferences.humanize,
      quick,
      speed,
    );
    if (attempt === 0 && (!firstTurn(fen) || !preferences.dynamicDelay)) {
      let wait = target(planned.duration).delay;
      while (wait > 0) {
        render({ notice: (wait / 1000).toFixed(1) + "s" });
        await pause(Math.min(100, wait), signal);
        wait = target(planned.duration).delay;
      }
    }
    if (current()?.key !== snapshot.key) return;
    render({ notice: "Playing…" });
    ctx.lock(true);
    try {
      if (await confirm(ctx, move, planned, quick, speed)) {
        render({ notice: "Played" });
        return;
      }
    } finally {
      ctx.lock(false);
    }
  }
  throw Error("Move rejected");
}
