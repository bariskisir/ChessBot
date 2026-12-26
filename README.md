# ChessBot

ChessBot is a Chrome Manifest V3 extension for Chess.com and Lichess. Its four local engines analyze the board on your computer.

## Install

Use Node.js 22.18 or newer and npm.

```sh
npm ci
npm run build
```

Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select the generated `dist/` directory. Reload your board tab.

## Using the card

Drag the top row to move the card. Open the arrow at the lower right to check Auto Play, select an engine or change other settings. Press Escape to close the settings. **Start** runs the selected mode. **Stop** cancels pending searches, input and follow-up actions.

**Auto Play and Auto New Match start enabled.** Turn off Auto Play before pressing Start for manual analysis. This disables both follow-up actions, both delay controls and Humanize while keeping their saved values. Use automation only where permitted. The extension behaves the same for all opponent types.

The active mode (Best Move or Average Move) stays visible beside the two previous suggestions. The latest suggestion stays in large type during the opponent’s turn. When the next search starts, it slides left into the history. Three animated dots occupy its place until the engine returns a new move. A black and white bar shows the Stockfish 19 Lite evaluation. Positive scores favor White. An em dash indicates unavailable information. The evaluation stays visible between turns.

| Group | Initial settings |
| --- | --- |
| Engine | Lozza 2, depth 7, Average Move on, 10 variations |
| Play | Auto Play, Dynamic Delay, Humanize and Auto New Match on. Auto Rematch off |
| Mistakes | 25% chance when eligible, Keep Eval 2.0 |

- **Average Move** prioritizes the shortest winning mate. Otherwise it checks moves near the average of the non-losing candidates. Below five seconds it switches to best move for that match, preserving the saved preference. Variations is available only when averaging is active.
- **Dynamic Delay** accounts for elapsed analysis time, remaining time and increment. Untimed games add no dynamic wait, and each player's first move skips extra waiting. Turning it off enables Random Delay with options from off through 2.5 seconds up to 2 minutes. The delay starts around half a second and grows with the move count up to the chosen maximum, including the animated move time.
- **Humanize** adds natural paced timing, curved drag paths and varied delay choices. Both sites always receive trusted pointer input; Humanize makes the movement and rhythm look human-like. It does not hide the panel.
- **Mistake** can pick a weaker verified alternative while retaining at least the configured advantage. Set it to zero to disable mistakes and the Keep Eval control.
- **Auto New Match** takes priority over a rematch. Arena continuation can request tournament metadata from Chess.com and use the site's own controls.

The card starts with defaults in a separate local settings record. New preferences and card position persist across reloads.

## Engines and permissions

| Engine | Reference Elo | Source |
| --- | ---: | --- |
| Lozza 2 | 2554 | [Pinned source](https://github.com/namanthanki/lozza/tree/3c222b28b76e0e3dc3e5fa417e8aae15642dc114) |
| Lozza 5 | 3071 | [Pinned source](https://github.com/namanthanki/lozza/tree/3ef2967740e7e1103078531b8b83eb49ceff3b2a) |
| Stockfish 10 | 3447 | `stockfish@10.0.2` |
| Stockfish 19 Lite | 3792 | `stockfish@19.0.1` single-threaded Lite |

Ratings come from different CCRL pools. Stockfish 19 Lite displays the full engine's reference rating. Actual strength depends on depth, time and hardware.

Chrome storage holds preferences and short-lived per-tab session state, so the page does not see extension keys in page storage. An offscreen document runs local workers. Auto Play uses the debugger permission to send trusted board input on both Chess.com and Lichess. Chrome may display a debugging notice. The extension does not download executable code. In Racer and Storm, turn and castling information can be estimates when game history is hidden.

## Development

```sh
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The browser suite uses a temporary profile and local intercepted pages. It loads the unpacked extension and tests the real engine workers. Use `npm run icons` to regenerate PNG sizes from the SVG.

The application is MIT licensed. Bundled engines are GPL-3.0. Their licenses are distributed with them in `public/vendor/`.
