// Asks the real free service one question, without a key, and takes the pictures of the README. Usage: node test/live.mjs FOLDER
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const folder = process.argv[2] || "docs", browser = await chromium.launch();
async function open(options, saved) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1.5, ...options });
  await context.addInitScript((s) => { localStorage.nokey ??= s; }, JSON.stringify(saved));
  const page = await context.newPage();
  await page.goto(process.env.ADDRESS || pathToFileURL("nokey.html").href);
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
// Ten things people really do, against the real services, without a key. Each has something that can be checked.
if (what === "check") {
  const bad = [], page = await open({ locale: "en-US" }, {}), sent = [];
  page.on("request", (r) => { if (r.method() === "POST") sent.push(r.headers()); });
  const last = () => page.locator(".turn").last().locator(".answer");
  const step = async (name, action, right) => {
    const began = Date.now(); let got = "";
    try { await action(); await page.waitForFunction(() => document.querySelector("#send").textContent === "Send", null, { timeout: 170_000 }); got = (await last().allInnerTexts()).join("\n---\n"); } catch (error) { got = String(error); }
    const ok = await right(got); if (!ok) bad.push(name);
    console.log(`${ok ? "ok " : "BAD"} ${name} | ${((Date.now() - began) / 1000).toFixed(1)} s | ${(await last().locator("header").allInnerTexts()).join(" / ").replace(/\s+/g, " ")}${ok ? "" : ` | ${got.slice(0, 400)}`}`);
  };
  const type = async (text) => { await page.fill("#input", text); await page.press("#input", "Enter"); };
  await step("arithmetic", () => type("What is 37 * 43? Only the number."), (x) => /1[,.]?591/.test(x));
  await step("remembers", () => type("Add 9 to that. Only the number."), (x) => /1[,.]?600/.test(x));
  await page.click("#new");
  await step("Chinese", () => type("把“这事儿不急”翻译成英文，只给译文。"), (x) => /rush|hurry|urgent/i.test(x));
  await page.click("#new");
  await step("table", () => type("A markdown table of the four largest planets with their diameter in km."), async () => await page.locator(".text table tr").count() >= 5);
  await page.click("#new");
  await page.setInputFiles("#file", { name: "sales.csv", mimeType: "text/csv", buffer: Buffer.from("month,sales\nJan,120\nFeb,345\nMar,99\n") });
  await step("text file", () => type("Which month had the most sales? One word."), (x) => /Feb/i.test(x));
  await page.click("#new");
  const picture = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 500; c.height = 200; const p = c.getContext("2d"); p.fillStyle = "#fff"; p.fillRect(0, 0, 500, 200); p.fillStyle = "#000"; p.font = "90px sans-serif"; p.fillText("HELLO 42", 30, 130); return c.toDataURL().split(",")[1]; });
  await page.setInputFiles("#file", { name: "sign.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") });
  await step("picture", () => type("What does the sign say?"), (x) => /HELLO\s*42/i.test(x));
  await page.click("#new");
  await step("long answer", () => type("Write a 700 word story about a lighthouse."), (x) => x.length > 2000);
  await page.click("#new");
  await step("web page that runs", () => type("One HTML file with a button that counts its clicks. The button shows only the number, starting at 0."), async () => {
    await page.getByRole("button", { name: "Run", exact: true }).first().click(); const button = page.frameLocator("iframe").locator("button").first();
    await button.click(); await button.click(); return /2/.test(await page.frameLocator("iframe").locator("body").innerText());
  });
  await page.click("#new"); await page.click("#add"); await page.fill("#find", "qwen"); await page.locator(".models button").first().click();
  await step("two models side by side", () => type("Capital of Australia? One word."), (x) => (x.match(/Canberra/g) || []).length === 2);
  await page.reload(); await page.waitForTimeout(3000);
  const kept = await page.locator("#chats > div").count(); if (kept !== 8) bad.push(`chats kept: ${kept}`);
  if (sent.some((h) => h.authorization)) bad.push("a key was sent");
  console.log(bad.length ? `FAILED: ${bad.join(", ")}` : `all good, ${sent.length} requests, none with a key`); process.exitCode = bad.length ? 1 : 0;
}
await browser.close();
