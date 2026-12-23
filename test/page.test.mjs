// The finished file, opened from disk in real browsers. The services are played by the test, so no network is needed.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import * as engines from "playwright";

const address = pathToFileURL("nokey.html").href;
const kinds = (process.env.BROWSERS || "chromium").split(",");
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "retry-after" };
const stream = (...pieces) => ({ status: 200, headers: { ...headers, "content-type": "text/event-stream" }, body: pieces.map((p) => `data: ${JSON.stringify({ choices: [{ delta: p }] })}\n\n`).join("") + "data: [DONE]\n\n" });
const json = (status, body, more = {}) => ({ status, headers: { ...headers, ...more, "content-type": "application/json" }, body: JSON.stringify(body) });

for (const kind of kinds) {
  let browser;
  before(async () => { browser = await engines[kind].launch(); });
  after(() => browser.close());

  // `answer(request body, host)` plays every service.
  async function open(answer, options = {}) {
    const context = await browser.newContext({ locale: "en-US", ...options }), page = await context.newPage(), asked = [], errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await context.route(/^https?:/, async (route) => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith("/models")) {
        if (url.host === "api.groq.com") return route.fulfill(request.headers().authorization === "Bearer good" ? json(200, { data: [{ id: "openai/gpt-oss-120b" }] }) : json(401, { error: { message: "Invalid API Key" } }));
        return route.fulfill(json(200, { data: [{ id: "kilo-auto/free", name: "Auto Free", isFree: true }, { id: "nvidia/nemotron-3-ultra:free", name: "NVIDIA: Nemotron 3 Ultra (free)", isFree: true }, { id: "v/sees:free", name: "Sees", isFree: true, architecture: { input_modalities: ["text", "image"] } }, { id: "paid", name: "Paid", isFree: false }] }));
      }
      const body = request.postDataJSON();
      asked.push({ host: url.host, key: request.headers().authorization, ...body });
      return route.fulfill(await answer(body, url.host));
    });
    await page.goto(address);
    return { page, asked, errors, context };
  }
  const say = async (page, text) => { await page.fill("#input", text); await page.press("#input", "Enter"); await page.waitForFunction(() => document.querySelector("#send").textContent === "Send"); };

  test(`${kind}: chat without a key, thoughts, second question, reload`, async () => {
    const { page, asked, errors } = await open((b) => stream({ reasoning: "hmm" }, { content: `You said **${b.messages.at(-1).content}**` }));
    await say(page, "one");
    assert.equal(await page.locator(".answer strong").innerText(), "one");
    assert.equal(await page.locator("details summary").innerText(), "Thoughts");
    await say(page, "two");
    assert.deepEqual(asked[1].messages.map((m) => m.content), ["one", "You said **one**", "two"]);
    assert.equal(asked[0].key, undefined); assert.equal(asked[0].model, "kilo-auto/free");
    await page.reload();
    await page.locator("#chats button", { hasText: "one" }).first().click();
    assert.equal(await page.locator(".answer").count(), 2);
    assert.deepEqual(errors, []);
  });

  test(`${kind}: a full service is skipped`, async () => {
    const { page, asked } = await open((b) => b.model === "kilo-auto/free" ? json(429, { error: { message: "limit" } }, { "retry-after": "120" }) : stream({ content: "from the second" }));
    await say(page, "hi");
    assert.equal(await page.locator(".text").innerText(), "from the second");
    assert.match(await page.locator(".answer .under").innerText(), /1 was busy, took the next one/);
    await say(page, "again");
    assert.deepEqual(asked.map((a) => a.model), ["kilo-auto/free", "nvidia/nemotron-3-ultra:free", "nvidia/nemotron-3-ultra:free"]);
  });

  test(`${kind}: a silent service is left after 20 seconds`, async () => {
    const { page } = await open((b) => b.model === "kilo-auto/free" ? new Promise(() => {}) : stream({ content: "awake" }));
    await say(page, "hi");
    assert.equal(await page.locator(".text").innerText(), "awake");
    assert.match(await page.locator(".answer .under span").getAttribute("title"), /no answer for 20 seconds/);
  });

  test(`${kind}: all services down`, async () => {
    const { page } = await open(() => json(503, { error: "down" }));
    await say(page, "hi");
    assert.match(await page.locator(".answer .bad").innerText(), /No free model answers right now[\s\S]*503 down/);
  });

  test(`${kind}: keys are checked and go only to their own service`, async () => {
    const { page, asked } = await open((b, host) => stream({ content: host }));
    await page.click("#services");
    await page.getByLabel("Groq key").fill("bad"); await page.getByLabel("Groq key").blur();
    await page.getByText("401 Invalid API Key").waitFor();
    await page.getByLabel("Groq key").fill("good"); await page.getByLabel("Groq key").blur();
    await page.locator(".service", { hasText: "Groq" }).getByText("1 models ready").waitFor();
    await page.getByRole("button", { name: "Close" }).click();
    await page.click("#add"); await page.locator(".models button", { hasText: "Nemotron 3 Ultra" }).click();
    await say(page, "compare");
    assert.deepEqual(await page.locator(".many .text").allInnerTexts(), ["api.groq.com", "api.kilo.ai"]);
    await page.reload();
    await page.locator(".pick", { hasText: "Nemotron 3 Ultra" }).waitFor();
    assert.deepEqual(asked.map((a) => [a.host, a.key]).sort(), [["api.groq.com", "Bearer good"], ["api.kilo.ai", undefined]]);
  });

  test(`${kind}: pictures and text files`, async () => {
    const { page, asked } = await open(() => stream({ content: "ok" }));
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    await page.setInputFiles("#file", [{ name: "dot.png", mimeType: "image/png", buffer: png }, { name: "a.csv", mimeType: "text/csv", buffer: Buffer.from("x,y\n1,2") }]);
    await page.locator(".file").nth(1).waitFor();
    await say(page, "look");
    assert.equal(asked[0].model, "v/sees:free");
    assert.match(asked[0].messages[0].content[0].text, /File a\.csv:\n```\nx,y\n1,2\n```\n\nlook/);
    assert.match(asked[0].messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,/);
    await page.setInputFiles("#file", { name: "b.bin", mimeType: "application/octet-stream", buffer: Buffer.from([255, 254, 0, 200]) });
    await page.getByText("b.bin is not a picture or a text file").waitFor();
  });

  test(`${kind}: text from a model cannot run in the page`, async () => {
    const evil = '<img src=x onerror="window.bad=1"> [x](javascript:alert(1)) <script>window.bad=1</script>\n\n```html\n<b id="x">hi</b><script>try { document.title = parent.document.title } catch { document.body.append(" locked out") }</script>\n```';
    const { page } = await open(() => stream({ content: evil }));
    await say(page, "hi");
    assert.equal(await page.locator(".text img, .text a, .text > script").count(), 0);
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await page.frameLocator("iframe").getByText("hi locked out").waitFor();
    assert.equal(await page.evaluate(() => window.bad), undefined);
  });

  test(`${kind}: markdown`, async () => {
    const text = "# Title\n\n1. one\n   - inner `a|b`\n2. two\n\n| a | b |\n|---|:-:|\n| 1 | **2** |\n\n> quote\n\nx < y & [link](https://example.org/a_b) end.\n\n```js\nif (a) {\n\n  b();\n}\n```\ntail";
    const { page } = await open(() => stream({ content: text }));
    await say(page, "hi");
    const box = page.locator(".text");
    assert.equal(await box.locator("h2").innerText(), "Title");
    assert.equal(await box.locator("ol > li").count(), 2); assert.equal(await box.locator("ol ul li code").innerText(), "a|b");
    assert.equal(await box.locator("td strong").innerText(), "2"); assert.equal(await box.locator("blockquote").innerText(), "quote");
    assert.equal(await box.locator("a").getAttribute("href"), "https://example.org/a_b");
    assert.equal(await box.locator("pre code").textContent(), "if (a) {\n\n  b();\n}"); assert.equal(await box.locator("> p").last().innerText(), "tail");
  });

  test(`${kind}: stop, edit, delete, Chinese, phone`, async () => {
    const { page, asked } = await open(async (b) => { if (b.messages[0].content === "slow") await new Promise((r) => setTimeout(r, 3000)); return stream({ content: "done" }); }, { locale: "zh-CN", viewport: { width: 390, height: 800 } });
    assert.equal(await page.locator("h1").innerText(), "直接问，不用注册，不用 key。");
    await page.fill("#input", "slow"); await page.press("#input", "Enter");
    await page.locator("#send", { hasText: "停止" }).click();
    await page.locator("#send", { hasText: "发送" }).waitFor();
    await page.getByRole("button", { name: "编辑" }).click();
    assert.equal(await page.inputValue("#input"), "slow");
    await page.fill("#input", "fast"); await page.press("#input", "Enter");
    await page.locator(".text", { hasText: "done" }).waitFor();
    assert.deepEqual(asked.at(-1).messages, [{ role: "user", content: "fast" }]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click("#menu"); await page.locator("#chats button").last().click(); await page.locator("dialog .main").click();
    await page.locator("h1").waitFor();
    await page.waitForFunction(() => !document.querySelector("#chats div"));
  });
}
