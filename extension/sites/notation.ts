import { Chess } from "chess.js";

export const placement = (fen: string) => fen.split(" ")[0]!;
export const start = new Chess().fen();

export function rows(pieces: Map<string, string>) {
  return Array.from("87654321", (rank) =>
    Array.from("abcdefgh", (file) => pieces.get(file + rank) ?? ".")
      .join("")
      .replace(/\.+/g, (s) => String(s.length)),
  ).join("/");
}

export function legalHistory(list: string[], layout: string) {
  const chess = new Chess();
  try {
    for (const san of list) chess.move(san);
    if (placement(chess.fen()) === layout) return chess.fen();
  } catch {}
  if (list.length > 512 || list.every((s) => /^[a-hKQRBNO0]/.test(s))) return null;
  let remaining = 4096;
  const simplified = (san: string) =>
    san
      .replace(/[+#?!\s]/g, "")
      .replaceAll("0", "O")
      .replace(":", "x");
  function match(index: number, game: Chess, letters: Map<string, string>): string | null {
    if (--remaining < 0) return null;
    if (index === list.length) return placement(game.fen()) === layout ? game.fen() : null;
    const text = simplified(list[index]!);
    for (const san of game.moves()) {
      const actual = simplified(san);
      if (actual.length !== text.length) continue;
      const next = new Map(letters);
      const ok = Array.from(actual).every((char, i) => {
        const label = text[i]!;
        if (!/[KQRBN]/.test(char)) return label === char;
        if (!/\p{L}/u.test(label) || /[a-hx]/.test(label)) return false;
        if (!next.has(label)) next.set(label, char);
        return next.get(label) === char;
      });
      if (!ok) continue;
      game.move(san);
      const fen = match(index + 1, game, next);
      game.undo();
      if (fen) return fen;
    }
    return null;
  }
  return match(0, new Chess(), new Map());
}

export function advance(fen: string, layout: string) {
  if (placement(fen) === layout) return fen;
  const result = new Set<string>();
  const position = new Chess(fen);
  for (const move of position.moves({ verbose: true })) {
    if (placement(move.after) === layout) result.add(move.after);
    else {
      position.move(move);
      for (const response of position.moves({ verbose: true })) {
        if (placement(response.after) === layout) result.add(response.after);
      }
      position.undo();
    }
  }
  return result.size === 1 ? [...result][0]! : null;
}
