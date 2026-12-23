// Puts everything into one file: nokey.html
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
const [page, style, script] = await Promise.all([readFile("src/index.html", "utf8"), readFile("src/style.css", "utf8"),
  build({ entryPoints: ["src/main.js"], bundle: true, format: "esm", target: "es2023", charset: "utf8", write: false }).then((r) => r.outputFiles[0].text)]);
if (script.includes("</script")) throw new Error("the script would end the page too early");
await writeFile("nokey.html", page.replace("/*STYLE*/", () => style).replace("/*SCRIPT*/", () => script));
