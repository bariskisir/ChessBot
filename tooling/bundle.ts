import { cp, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { build, type Plugin } from "esbuild";
import { compile } from "sass";

const root = resolve(import.meta.dirname, "..");
const dist = resolve(root, "dist");
async function version(file: string): Promise<string> {
  return JSON.parse(await readFile(resolve(root, file), "utf8")).version;
}

const styles: Plugin = {
  name: "shadow-styles",
  setup(builder) {
    builder.onLoad({ filter: /\.scss$/ }, ({ path }) => ({
      contents: compile(path, { style: "compressed" }).css,
      loader: "text",
    }));
  },
};
const release = await version("public/manifest.json");
if (release !== (await version("package.json"))) throw new Error("Mismatched release versions");
await rm(dist, { recursive: true, force: true });
await build({
  absWorkingDir: root,
  entryPoints: {
    background: "extension/platform/router.ts",
    content: "extension/panel/attach.ts",
    offscreen: "extension/search/queue.ts",
    "lozza-worker": "extension/search/lozza.ts",
  },
  outdir: dist,
  format: "iife",
  target: "chrome120",
  bundle: true,
  loader: { ".png": "dataurl" },
  sourcemap: true,
  minify: false,
  legalComments: "inline",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [styles],
});
for (const asset of ["manifest.json", "offscreen.html", "icons", "vendor"]) {
  await cp(resolve(root, "public", asset), asset === "vendor" ? dist : resolve(dist, asset), {
    recursive: true,
  });
}
console.log("Built ChessBot", release);
