// Real free models, real searches: does the answer come, and is it right? Usage: node test/live-tools.mjs [MODEL as service::id]
import { pathToFileURL } from "node:url"; import { chromium } from "playwright";
const browser = await chromium.launch(), context = await browser.newContext({ locale: "en-US" }); if (process.argv[2]) await context.addInitScript((p) => { localStorage.nokey ??= JSON.stringify({ picks: [p] }); }, process.argv[2]);
const cases = [["Who won the 2026 Nobel Prize in Physics? One sentence, with a source.", null], ["What is 48271 * 9973 - 17? Only the number.", /481[, ]?406[, ]?666/], ["What is the weather in Oslo right now?", null], ["How much is 250 USD in EUR at today's rate?", null], ["用一句话说说今天人工智能领域的一条新闻，并给出网址。", /https?:/], ["Which invoice number belongs to Lindgren?", /4471/]];
await Promise.all(cases.map(async ([question, right], i) => {
  const page = await context.newPage(), began = Date.now(); await page.goto(pathToFileURL("nokey.html").href); await page.waitForTimeout(2500);
  if (i === 5) await page.setInputFiles("#file", { name: "bills.txt", mimeType: "text/plain", buffer: Buffer.from(`${"Invoice 1000 Other 5 EUR\n".repeat(3000)}Invoice 4471 Lindgren 320 EUR\n`) });
  await page.fill("#input", question); await page.press("#input", "Enter"); await page.waitForFunction(() => document.querySelector(".answer .under"), null, { timeout: 80_000 }).catch(() => {});
  const [who, steps, text, bad, under] = await page.evaluate(() => [".answer > header", ".steps", ".text", ".answer .bad", ".answer .under"].map((s) => document.querySelector(s)?.innerText.replace(/\s+/g, " ") ?? "")); console.log(`${right ? (right.test(text) ? "RIGHT" : "WRONG") : "LOOK"} ${Date.now() - began} ms | ${question.slice(0, 45)} | ${who} | ${steps.slice(0, 200)} | ${text.slice(0, 260)} | ${bad.slice(0, 200)} ${under.slice(0, 60)}`);
}));
await browser.close();
