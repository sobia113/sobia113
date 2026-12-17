import { build } from "esbuild";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const assets = {};
for (const [path, file, mime] of [
  ["/", "index.html", "text/html"],
  ["/app.js", "app.js", "application/javascript"],
  ["/style.css", "style.css", "text/css"],
]) {
  assets[path] = [
    mime,
    readFileSync("public/" + file, "utf8").replace(
      '<html lang="en">',
      '<html lang="en" data-runtime="edge">',
    ),
  ];
}
mkdirSync("out", { recursive: true });
await build({
  entryPoints: ["edge/worker.js"],
  bundle: true,
  format: "esm",
  outfile: "out/index.mjs",
  plugins: [
    {
      name: "assets",
      setup(b) {
        b.onResolve({ filter: /^\.\/assets\.js$/ }, () => ({
          path: "assets",
          namespace: "bundle",
        }));
        b.onLoad({ filter: /.*/, namespace: "bundle" }, () => ({
          contents: "export const assets=" + JSON.stringify(assets),
        }));
      },
    },
  ],
});
