// Puts everything into one file: nokey.html
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
// Sakura's package is made for Node. The page takes three of its parts, which need only two small things from Node.
const NODE = "export const randomUUID = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); export const readFile = async () => { throw new Error('There are no files here.'); };";
const sakura = { name: "sakura", setup(b) {
  b.onResolve({ filter: /^sakura:/ }, (a) => ({ path: resolve("node_modules/sakura-agent/dist/packages", a.path.slice(7)) }));
  b.onResolve({ filter: /^node:/ }, (a) => ({ path: a.path, namespace: "node" })); b.onLoad({ filter: /.*/, namespace: "node" }, () => ({ contents: NODE }));
} };
const [page, style, script] = await Promise.all([readFile("src/index.html", "utf8"), readFile("src/style.css", "utf8"),
  build({ entryPoints: ["src/main.js"], bundle: true, format: "esm", target: "es2023", charset: "utf8", write: false, minifySyntax: true, minifyWhitespace: true, plugins: [sakura] }).then((r) => r.outputFiles[0].text)]);
if (script.includes("</script")) throw new Error("the script would end the page too early");
await writeFile("nokey.html", page.replace("/*STYLE*/", () => style).replace("/*SCRIPT*/", () => script));
