import type { Color } from "chess.js";
export const roles: Record<string, string> = {
  pawn: "p",
  knight: "n",
  bishop: "b",
  rook: "r",
  queen: "q",
  king: "k",
};
export const names = ["pawn", "knight", "bishop", "rook", "queen", "king"];
export type Mode = "chess" | "round" | "puzzle" | "speed";
export interface Surface {
  board: HTMLElement;
  mode: Mode;
  flipped: boolean;
  player: Color;
  root: ParentNode;
}

export function locate(): Surface | null {
  if (location.hostname.endsWith("chess.com")) {
    const board = document.querySelector<HTMLElement>("wc-chess-board,chess-board");
    if (!board) return null;
    const flipped = board.classList.contains("flipped");
    return { board, mode: "chess", root: document, flipped, player: flipped ? "b" : "w" };
  }
  const board = document.querySelector<HTMLElement>(
    ".round__app .round__app__board cg-board,.puzzle-play .puzzle__board cg-board,.storm--play .puz-board cg-board,.racer--play:not(.racer--post) .puz-board cg-board",
  );
  const root = board?.closest(".round__app,.puzzle-play,.storm--play,.racer--play");
  if (!board || !root) return null;
  const mode = root.matches(".round__app") ? "round" : root.matches(".puzzle-play") ? "puzzle" : "speed";
  if (mode === "round" && !board.closest(".variant-standard")) return null;
  const flipped = !!board.closest(".orientation-black");
  let player: Color = flipped ? "b" : "w";
  if (mode === "round") {
    const urls = [
      location.pathname,
      document.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.content,
      root.querySelector<HTMLAnchorElement>("a.analysis")?.href,
    ];
    const side = urls.join(" ").match(/\/\w{8}(?:\w{4})?\/(white|black)\b/)?.[1];
    if (side) player = side === "white" ? "w" : "b";
  } else {
    const king = root.querySelector(".puzzle__feedback .player piece.king");
    const pov = root.querySelector(".puz-clock__pov")?.textContent ?? "";
    if (king) player = king.matches(".black") ? "b" : "w";
    else if (/black|white/i.test(pov)) player = /black/i.test(pov) ? "b" : "w";
    else {
      const i = Array.from(root.querySelectorAll(".puzzle__moves .tview2 > move")).findLastIndex((el) =>
        el.matches(".good"),
      );
      if (i >= 0) player = i % 2 ? "b" : "w";
    }
  }
  return { board, mode, root, flipped, player };
}

export function grid(square: string, flipped: boolean) {
  const file = square.charCodeAt(0) - 97,
    rank = Number(square[1]) - 1;
  return { col: flipped ? 7 - file : file, row: flipped ? rank : 7 - rank };
}

export function cell(item: HTMLElement, area: Surface) {
  const rect = area.board.getBoundingClientRect();
  if (!item.style.transform || !rect.width || !rect.height) return;
  const m = new DOMMatrixReadOnly(item.style.transform);
  const x = (m.m41 * 8) / rect.width,
    y = (m.m42 * 8) / rect.height;
  const col = Math.round(x),
    row = Math.round(y);
  if (Math.abs(x - col) > 0.02 || Math.abs(y - row) > 0.02 || col < 0 || row < 0 || col > 7 || row > 7)
    return;
  return "abcdefgh"[area.flipped ? 7 - col : col]! + String(area.flipped ? row + 1 : 8 - row);
}

export function readPieces(area: Surface) {
  const map = new Map<string, string>();
  if (area.mode === "chess") {
    for (const el of area.board.querySelectorAll(".piece")) {
      const [, side, kind] = /\b([bw])([kqrbnp])\b/.exec(el.className) ?? [];
      const [, file, rank] = /\bsquare-([1-8])([1-8])\b/.exec(el.className) ?? [];
      if (!file || !kind || !rank) continue;
      const at = "abcdefgh"[Number(file) - 1]! + rank;
      if (map.has(at)) return null;
      map.set(at, side === "w" ? kind.toUpperCase() : kind);
    }
  } else {
    for (const el of area.board.querySelectorAll<HTMLElement>(":scope > piece:not(.ghost)")) {
      const square = cell(el, area);
      const kind = roles[names.find((name) => el.classList.contains(name)) ?? ""];
      if (!square || !kind || map.has(square) || !el.matches(".black,.white")) return null;
      map.set(square, el.matches(".white") ? kind.toUpperCase() : kind);
    }
  }
  return map;
}

export function unmark() {
  document.querySelectorAll("[data-chessbot-mark]").forEach((e) => e.remove());
}

export function mark(area: Surface, lan: string, risk: boolean) {
  unmark();
  for (const i of [0, 2]) {
    const { row, col } = grid(lan.slice(i, i + 2), area.flipped);
    const mark = document.createElement("div");
    mark.dataset.chessbotMark = risk ? "risk" : "move";
    if (!i) mark.dataset.origin = "";
    mark.dataset.col = String(col);
    mark.dataset.row = String(row);
    area.board.append(mark);
  }
}
