import type { Settings } from "./schema";

export function availability(settings: Settings, lowTime = false) {
  const playing = settings.autoPlay;
  return {
    autoPlay: true,
    depth: true,
    dynamicDelay: playing,
    autoPlayDelay: playing && !settings.dynamicDelay,
    humanize: playing,
    dynamicSpeed: playing && settings.humanize,
    animationSpeed: playing && settings.humanize && !settings.dynamicSpeed,
    autoNewMatch: playing,
    autoRematch: playing,
    averageMove: !lowTime,
    lines: !lowTime && settings.averageMove,
    mistakeProbability: !lowTime,
    mistakeKeep: !lowTime && settings.mistakeProbability > 0,
  };
}

export function effective(settings: Settings, lowTime = false): Settings {
  const allowed = availability(settings, lowTime);
  return {
    ...settings,
    averageMove: allowed.averageMove && settings.averageMove,
    lines: allowed.lines ? settings.lines : 1,
    mistakeProbability: allowed.mistakeProbability ? settings.mistakeProbability : 0,
    autoPlayDelay: allowed.autoPlayDelay ? settings.autoPlayDelay : 0,
    dynamicDelay: allowed.dynamicDelay && settings.dynamicDelay,
    humanize: allowed.humanize && settings.humanize,
    dynamicSpeed: allowed.dynamicSpeed && settings.dynamicSpeed,
    autoNewMatch: allowed.autoNewMatch && settings.autoNewMatch,
    autoRematch: allowed.autoRematch && settings.autoRematch,
  };
}
