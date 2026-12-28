import type { Settings } from "../preferences/schema";
import type { Clock } from "./budget";

export const EMERGENCY = {
  thresholdMs: 5000,
  searchMs: 250,
  animationSpeed: 10,
  bufferMs: 600,
  searchCutoffMs: 100,
  mistakeMinMs: 300,
  mistakeVerifyMinMs: 150,
  evalMaxMs: 1000,
} as const;

export function isEmergency(clock: Pick<Clock, "left"> | null): boolean {
  return clock !== null && clock.left <= EMERGENCY.thresholdMs;
}

export function safeRemaining(left: number, spent = 0): number {
  return Math.max(0, left - EMERGENCY.bufferMs - spent);
}

export function applyEmergencyBudget(clock: Pick<Clock, "left"> | null, share: number) {
  const emergency = isEmergency(clock);
  const available = clock ? safeRemaining(clock.left) / 4 : Infinity;
  const search = Math.floor(Math.min(available, emergency ? EMERGENCY.searchMs : share));
  return { search, delay: emergency ? 0 : search, emergency };
}

export function applyEmergencyDelay(clock: Pick<Clock, "left"> | null, delay: number) {
  return isEmergency(clock) ? 0 : delay;
}

export function applyEmergencyGesture(
  preferences: Pick<Settings, "humanize">,
  clock: Pick<Clock, "left"> | null,
  baseSpeed: number,
) {
  const quick = preferences.humanize && isEmergency(clock);
  return {
    quick,
    speed: quick ? EMERGENCY.animationSpeed : baseSpeed,
  };
}
