import { Chess } from "chess.js";

export function html(lichess: boolean, css: string, fen = new Chess().fen(), flip = false) {
  const board = lichess
    ? '<div class="variant-standard"><div class="round__app"><div class="round__app__board main-board"><div class="cg-wrap orientation-' +
      (flip ? "black" : "white") +
      '"><cg-board></cg-board></div></div><i5d><app></app></i5d></div></div>'
    : '<wc-chess-board></wc-chess-board><div id="board-layout-player-bottom"><div class="clock-player-turn"></div></div>';
  const symbols = { p: "pawn", r: "rook", n: "knight", q: "queen", k: "king", b: "bishop" };
  const game = new Chess(fen);
  const markup = game
    .board()
    .flat()
    .map((cell) => {
      if (!cell) return "";
      const col = cell.square.charCodeAt(0) - 97,
        rank = Number(cell.square[1]);
      if (lichess)
        return `<piece class="${symbols[cell.type]} ${cell.color === "w" ? "white" : "black"}" style="transform:translate(${60 * (flip ? 7 - col : col)}px,${60 * (flip ? rank - 1 : 8 - rank)}px)"></piece>`;
      return `<div class="piece ${cell.color}${cell.type} square-${col + 1}${rank}"></div>`;
    })
    .join("");
  return `<!doctype html><html><head><style>${css}</style></head><body>${board.replace(lichess ? "</cg-board>" : "</wc-chess-board>", (s) => markup + s)}</body></html>`;
}
