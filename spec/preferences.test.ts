import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SETTINGS } from "../extension/preferences/schema";
import { effective, availability } from "../extension/preferences/availability";

test("Analysis disables all automatic actions without mutating preferences", () => {
  const saved = {
    ...DEFAULT_SETTINGS,
    autoPlay: false,
    autoRematch: true,
    dynamicSpeed: true,
    animationSpeed: 7,
  };
  const active = effective(saved);
  const controls = availability(saved);
  for (const name of [
    "autoRematch",
    "autoNewMatch",
    "autoPlayDelay",
    "dynamicDelay",
    "humanize",
    "dynamicSpeed",
  ] as const) {
    assert.equal(controls[name], false);
    assert.ok(!active[name]);
  }
  assert.equal(controls.animationSpeed, false);
  assert.equal(availability({ ...saved, autoPlay: true, humanize: false }).dynamicSpeed, false);
  assert.equal(availability({ ...saved, autoPlay: true, humanize: false }).animationSpeed, false);
  assert.equal(availability({ ...saved, autoPlay: true, humanize: true, dynamicSpeed: true }).dynamicSpeed, true);
  assert.equal(availability({ ...saved, autoPlay: true, humanize: true, dynamicSpeed: true }).animationSpeed, false);
  assert.equal(availability({ ...saved, autoPlay: true, humanize: true, dynamicSpeed: false }).animationSpeed, true);
  const restored = effective({ ...saved, autoPlay: true });
  assert.ok(
    restored.autoRematch &&
      restored.autoNewMatch &&
      restored.dynamicDelay &&
      restored.humanize &&
      restored.dynamicSpeed,
  );
  assert.equal(restored.animationSpeed, 7);
  assert.equal(restored.autoPlayDelay, 0);
  assert.equal(effective({ ...saved, autoPlay: true, dynamicDelay: false }).autoPlayDelay, 2500);
});
test("Mean, verification and clock controls retain inactive choices", () => {
  const saved = { ...DEFAULT_SETTINGS, lines: 6, mistakeProbability: 0 };
  assert.equal(availability(saved).mistakeKeep, false);
  assert.equal(availability(saved, true).averageMove, false);
  assert.equal(availability({ ...saved, mistakeProbability: 25 }, true).mistakeProbability, false);
  assert.equal(availability({ ...saved, mistakeProbability: 25 }, true).mistakeKeep, false);
  assert.equal(effective({ ...saved, mistakeProbability: 25 }, true).mistakeProbability, 0);
  assert.equal(effective(saved, true).lines, 1);
  assert.equal(availability({ ...saved, averageMove: false }).lines, false);
  assert.equal(effective(saved).lines, 6);
});
