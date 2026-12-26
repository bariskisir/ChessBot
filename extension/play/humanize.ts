export function humanFactor(random: () => number = Math.random) {
  const spread = (random() + random() + random() + random() - 2) / 2;
  return Math.min(1.7, Math.max(0.55, Math.exp(spread * 0.45)));
}

export function randomTarget(max: number, humanized: boolean, random: () => number = Math.random) {
  if (max <= 0) return 0;
  if (!humanized) return Math.floor(random() * (max + 1));
  const shaped = 0.14 + 0.86 * Math.pow(random(), 1.35);
  return Math.min(max, Math.floor(max * shaped));
}
