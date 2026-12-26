# ChessBot contributor guide

ChessBot is a local Chrome Manifest V3 extension for Chess.com and Lichess. Use English identifiers and UI text. Keep authored code, tests and build scripts free of comments. Preserve third-party sources and license notices.

## Architecture

- `extension/panel` mounts a React card in a shadow root. Keep styles in `extension/theme` and pass geometry using CSS custom properties.
- `extension/preferences` validates local settings and card geometry. Accept only fixed engine IDs. Never read worker paths from storage.
- `extension/play` handles sessions, turn deadlines, decisions, confirmation and follow-up actions. Stop must cancel pending work. Keep the Stockfish 19 Lite evaluation independent from the selected move engine.
- `extension/sites` reads visible boards, reconciles history and handles site controls. Do not gate behavior by opponent type or computer-game routes. Keep analysis local.
- `extension/platform` routes document-scoped messages and serializes Lichess input per tab. Do not add remote code.
- `extension/search` manages UCI workers. Keep the evaluator and at most one alternative engine ready. Discard canceled results.
- `tooling` prepares assets, bundles the extension and renders icons. Never edit `dist/` or generated Stockfish files manually. Change package pins intentionally. Leave the pinned Lozza sources unchanged.

## Verification

Run `npm ci`, `npm run check`, `npm test` and `npm run build`. Run `npm run test:browser` with Playwright Chromium available. Keep strict TypeScript, unchecked indexed access checks and exact optional properties. Browser tests belong in `spec/`. Use temporary profiles, intercepted fixtures and real bundled engines. Never use a signed-in game or retain screenshot files.

The release workflow checks the tag against the extension manifest, validates sources and packages the generated `dist/` folder. Keep package and manifest versions aligned. Exclude `old/` from source discovery, commits and release artifacts.

