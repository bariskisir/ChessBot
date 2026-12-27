import { createRequire } from "node:module";
import { copyFile, mkdir, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const vendor = resolve(import.meta.dirname, "../public/vendor");

for (const name of ["stockfish", "stockfish-10"]) {
  const folder = dirname(require.resolve(name + "/package.json"));
  const lite = name === "stockfish";
  const assets = resolve(folder, lite ? "bin" : "src");
  const target = lite ? vendor : resolve(vendor, name);
  const base = lite
    ? (await readdir(assets)).find((file) => file.endsWith("-lite-single.js"))?.slice(0, -3)
    : "stockfish";
  if (!base) throw Error("Missing single-threaded Stockfish Lite");
  await mkdir(target, { recursive: true });
  await Promise.all(
    ["js", "wasm"].map((ext) =>
      copyFile(resolve(assets, base + "." + ext), resolve(target, "stockfish." + ext)),
    ),
  );
  await copyFile(resolve(folder, "Copying.txt"), resolve(target, "STOCKFISH-LICENSE.txt"));
}
