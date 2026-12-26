export interface Suggestion {
  position: string;
  san: string;
}

const historySize = 2;

export function remember(recent: readonly Suggestion[], position: string, san: string): Suggestion[] {
  const previous = recent.at(-1)?.position === position ? recent.slice(0, -1) : recent;
  return [...previous.slice(-historySize), { position, san }];
}

export function readSuggestions(recent: readonly Suggestion[], thinking: boolean) {
  return {
    current: thinking ? undefined : recent.at(-1)?.san,
    history: thinking ? recent.slice(-historySize) : recent.slice(0, -1),
  };
}
