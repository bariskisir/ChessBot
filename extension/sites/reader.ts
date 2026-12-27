import { Chess, type Color } from "chess.js";
import { advance, legalHistory, placement, rows, start } from "./notation";
import { cell, locate, names, readPieces, roles, type Surface } from "./surface";

export interface Snapshot extends Surface {
  fen: string;
  key: string;
  live: boolean;
}
function notation(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (node instanceof Element) {
    const icon =
      node.getAttribute("data-figurine") ??
      names.find((n) => node.matches("." + n + "-white,." + n + "-black"));
    if (icon != null) return (roles[icon] ?? icon).toUpperCase().replace(/^P$/, "");
  }
  return Array.from(node.childNodes, notation).join("");
}

function moves(area: Surface) {
  const query = {
    chess: "wc-simple-move-list .node",
    puzzle: ".puzzle__moves .tview2 > move:not(.fail)",
    round: "i5d app > z7yx",
    speed: ":not(*)",
  }[area.mode];
  const nodes = Array.from(area.root.querySelectorAll(query));
  const selected = nodes.findIndex((n) => n.matches(".selected,.a1t") || n.querySelector(".selected"));
  const active = selected < 0 || selected === nodes.length - 1;
  const list = nodes
    .slice(0, selected < 0 ? undefined : selected + 1)
    .map((el) => {
      const san =
        area.mode === "chess"
          ? notation(el)
          : Array.from(el.childNodes)
              .filter((n) => n.nodeType === Node.TEXT_NODE)
              .map(notation)
              .join("");
      return san.replace(/^\d+\.+/, "").replace(/[!?\s]/g, "");
    })
    .filter(Boolean);
  return { active, list };
}

function estimate(area: Surface, pieces: Map<string, string>, layout: string) {
  let side: Color = "w",
    rights = "";
  if (area.mode === "chess") {
    if (document.querySelector("#board-layout-player-bottom :is(.clock-player-turn,.player-info.active)"))
      side = area.player;
    else if (document.querySelector("#board-layout-player-top :is(.clock-player-turn,.player-info.active)"))
      side = area.player === "w" ? "b" : "w";
    for (const [rank, king, rook] of [
      ["1", "K", "R"],
      ["8", "k", "r"],
    ] as const) {
      if (pieces.get("e" + rank) !== king) continue;
      if (pieces.get("h" + rank) === rook) rights += king;
      if (pieces.get("a" + rank) === rook) rights += rank === "1" ? "Q" : "q";
    }
  } else {
    side = area.player;
    for (const marker of area.board.querySelectorAll<HTMLElement>("square.last-move")) {
      const piece = pieces.get(cell(marker, area) ?? "");
      if (piece && marker.getClientRects().length) side = piece === piece.toUpperCase() ? "b" : "w";
    }
  }
  return new Chess(`${layout} ${side} ${rights || "-"} - 0 1`).fen();
}

export class Reader {
  private board?: HTMLElement;
  private path = "";
  private last = "";
  private signature = "";
  private resolved: string | null = null;
  private owner: Color = "w";
  read(): Snapshot | null {
    const area = locate();
    if (
      !area ||
      area.board.matches(".dragging") ||
      area.board.querySelector(".dragging,.animating") ||
      area.root.querySelector("#promotion-choice")
    )
      return null;
    if (this.board !== area.board || this.path !== location.pathname) {
      this.board = area.board;
      this.path = location.pathname;
      this.owner = area.player;
      this.last = this.signature = "";
    }
    const pieces = readPieces(area);
    if (!pieces?.size) return null;
    const layout = rows(pieces);
    const { list, active } = moves(area);
    const history = area.mode === "puzzle" || !!area.root.querySelector("i5d app") || list.length > 0;
    const guessed = history ? null : estimateSafe(area, pieces, layout);
    const signature = JSON.stringify([layout, history, list, guessed]);
    if (this.signature !== signature) {
      this.signature = signature;
      let fen: string | null = null;
      if (history) fen = legalHistory(list, layout);
      else if (layout === placement(start)) fen = start;
      else if (area.mode === "chess") fen = guessed;
      else {
        if (this.last) fen = advance(this.last, layout);
        if (!fen && area.mode === "speed") {
          fen = guessed;
          this.owner = area.player;
        }
      }
      if (fen) this.last = fen;
      this.resolved = fen;
    }
    const fen = this.resolved;
    if (!fen) return null;
    if (area.mode === "speed") area.player = this.owner;
    const live =
      active &&
      (area.mode !== "puzzle" ||
        !!area.root.querySelector(".puzzle__feedback.play,.puzzle__feedback.good")) &&
      !area.root.querySelector(
        ".result-wrap .status,.game__meta section.status:not(:empty),wc-simple-move-list .result-row,wc-simple-move-list .game-result",
      );
    return { ...area, fen, live, key: [this.path, area.player, area.flipped, live, fen].join("|") };
  }
}
function estimateSafe(area: Surface, pieces: Map<string, string>, layout: string) {
  try {
    return estimate(area, pieces, layout);
  } catch {
    return null;
  }
}
