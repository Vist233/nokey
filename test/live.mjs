// Asks the real free service one question, without a key, and takes the pictures of the README. Usage: node test/live.mjs FOLDER
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const folder = process.argv[2] || "docs", browser = await chromium.launch();
async function open(options, saved) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1.5, ...options });
  await context.addInitScript((s) => { localStorage.nokey ??= s; }, JSON.stringify(saved));
  const page = await context.newPage();
  await page.goto(pathToFileURL("nokey.html").href);
  await page.waitForTimeout(4000);
  return page;
}
async function ask(page, text) {
  await page.fill("#input", text); await page.press("#input", "Enter");
  await page.waitForFunction(() => document.querySelectorAll(".answer .under").length === document.querySelectorAll(".answer").length && document.querySelector(".answer"), null, { timeout: 170_000 });
  console.log(await page.locator(".answer").evaluateAll((all) => all.map((a) => `${a.querySelector("header").innerText.replace(/\s+/g, " ")} | ${a.querySelector(".text").innerText.length} characters | ${a.querySelector(".under").innerText.replace(/\s+/g, " ")} ${a.querySelector(".bad")?.innerText || ""}`).join("\n")));
}
const what = process.argv[3] || "start";
if (what === "start") for (const [locale, name] of [["en-US", "en"], ["zh-CN", "zh"]]) await (await open({ locale }, { theme: "light" })).screenshot({ path: `${folder}/start-${name}.png` });
if (what === "compare") {
  const [locale, name, text] = process.argv[4] === "zh" ? ["zh-CN", "zh", "用三句话讲清楚：为什么天空是蓝的，晚霞却是红的？"] : ["en-US", "en", "In three sentences: why is the sky blue but the sunset red?"];
  const page = await open({ locale }, { theme: name === "zh" ? "light" : "dark", picks: ["kilo::nvidia/nemotron-3.5-super-vl:free", "kilo::recursive/flint-v1.1:free", "kilo::nvidia/nemotron-3.5-lightning:free"] });
  await ask(page, text);
  await page.screenshot({ path: `${folder}/compare-${name}.png` });
}
if (what === "run") {
  const page = await open({ locale: "en-US" }, { theme: "light" });
  await ask(page, "Write a playable snake game in one HTML file. Keep it short and pretty. It starts by itself and steers itself towards the food until I press an arrow key.");
  await page.getByRole("button", { name: "Run", exact: true }).first().click();
  await page.waitForTimeout(3500);
  await page.locator("iframe").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${folder}/run.png` });
}
await browser.close();
