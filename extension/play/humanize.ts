export function humanFactor(random: () => number = Math.random) {
  const spread = (random() + random() + random() + random() - 2) / 2;
  return Math.min(1.7, Math.max(0.55, Math.exp(spread * 0.45)));
}

export function randomTarget(
  max: number,
  humanized: boolean,
  random: () => number = Math.random,
  progress = 1,
) {
  if (max <= 0) return 0;
  const step = Math.max(0, Math.min(1, progress));
  const start = Math.min(max, 500);
  const ceiling = start + (max - start) * step;
  if (!humanized) return Math.min(max, Math.floor(random() * (ceiling + 1)));
  const floor = Math.min(ceiling, 400);
  const shaped = Math.pow(random(), 1.35);
  return Math.min(max, Math.floor(floor + (ceiling - floor) * shaped));
}

export function moveSpeed(speed: number, dynamic: boolean, random: () => number = Math.random) {
  return dynamic ? Math.min(10, 1 + Math.floor(random() * 10)) : speed;
}
