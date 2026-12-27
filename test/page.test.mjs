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

// What Kilo's list looked like on 2026-12-26: strong models, small ones, one that only calls tools, a router.
const full = () => json(200, { data: [["kilo-auto/free", "Auto Free"], ["upstage/solar-mini-4-5-free", "Upstage: Solar Mini 4.5 (free)"], ["prime-intellect/intellect-4:free", "Prime Intellect: INTELLECT-4 (free)"], ["~recursive/flint-latest:free", "Recursive: Flint Latest (free)"], ["scaledown/toolcall:free", "ScaleDown: Toolcall (free)"], ["liquid/lfm-3-1.7b:free", "LiquidAI: LFM3-1.7B (free)"], ["particle-ai/particle-1:free", "Particle AI: Particle-1 (free)"], ["nvidia/nemotron-3.5-super-vl:free", "NVIDIA: Nemotron 3.5 Super VL (free)"], ["nvidia/nemotron-3.5-lightning:free", "NVIDIA: Nemotron 3.5 Lightning (free)"], ["nvidia/nemotron-3-ultra-550b-a55b:free", "NVIDIA: Nemotron 3 Ultra (free)"], ["openrouter/free", "OpenRouter Free Models Router"], ["reflection/beam-contributor", "Reflection: Beam 1.0 Contributor"]].map(([id, name]) => ({ id, name, isFree: true, context_length: 256_000 })) });
const STRONG = ["Auto", "Beam 1.0", "Intellect-4", "Nemotron 3.5 Super", "Particle-1", "Qwen3.8 27B"], row = (page) => page.locator("#picks button").allInnerTexts(), pressed = (page) => page.locator("#picks [aria-pressed=true]").allInnerTexts();

for (const kind of kinds) {
  let browser;
  before(async () => { browser = await engines[kind].launch(kind === "chromium" && process.env.CHROME ? { executablePath: process.env.CHROME } : {}); });
  after(() => browser.close());

  // `answer(request body, host)` plays every service.
  async function open(answer, { prepare, models, saved, tools, ...options } = {}) {
    const context = await browser.newContext({ locale: "en-US", ...options });
    if (prepare) await context.addInitScript(prepare);
    const page = await context.newPage(), asked = [], errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await context.route(/^https?:/, async (route) => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith("/models")) {
        const list = models?.(url.host);
        if (list) return route.fulfill(list);
        if (url.host.endsWith("ovh.net")) return route.fulfill(json(200, { data: [{ id: "Qwen3.8-27B" }, { id: "gpt-oss-120b" }] }));
        return route.fulfill(json(200, { data: [{ id: "kilo-auto/free", name: "Auto Free", isFree: true }, { id: "nvidia/nemotron-3-ultra:free", name: "NVIDIA: Nemotron 3 Ultra (free)", isFree: true }, { id: "v/sees:free", name: "Sees", isFree: true, architecture: { input_modalities: ["text", "image"] } }, { id: "paid", name: "Paid", isFree: false }] }));
      }
      const body = request.postDataJSON();
      asked.push({ host: url.host, key: request.headers().authorization, ...body });
      return route.fulfill(await answer(body, url.host));
    });
    // Without tools, unless a test is about them: then a question goes out exactly as it was typed. Set from inside the page and not by an init script:
    // with one that touches localStorage, Chromium on a busy computer loses settings of a page opened from disk; without one it never did.
    const first = { tools: Boolean(tools) }, start = saved === undefined ? JSON.stringify(first) : /^\{"/.test(saved) ? JSON.stringify({ ...first, ...JSON.parse(saved) }) : saved;
    await page.goto(address); await page.evaluate((x) => { try { localStorage.nokey = x; } catch { /* a test forbids it */ } }, start); await page.reload(); await page.waitForLoadState("networkidle"); // the lists of models have arrived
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
    await page.click("#menu"); await page.locator("#chats button", { hasText: "one" }).first().click();
    assert.equal(await page.locator(".answer").count(), 2);
    assert.deepEqual(errors, []);
  });

  test(`${kind}: a full service is skipped`, async () => {
    const { page, asked } = await open((b) => b.model === "kilo-auto/free" ? json(429, { error: { message: "limit" } }, { "retry-after": "120" }) : stream({ content: "from the second" }));
    await say(page, "hi");
    assert.equal(await page.locator(".text").innerText(), "from the second");
    assert.match(await page.locator(".answer .under").innerText(), /1 was busy, took the next one/);
    await say(page, "again");
    assert.deepEqual(asked.map((a) => a.model), ["kilo-auto/free", "Qwen3.8-27B", "Qwen3.8-27B"]);
  });

  test(`${kind}: a silent service is left after 20 seconds`, async () => {
    const { page } = await open((b) => b.model === "kilo-auto/free" ? new Promise(() => {}) : stream({ content: "awake" }));
    await say(page, "hi");
    assert.equal(await page.locator(".text").innerText(), "awake");
    assert.match(await page.locator(".answer .skipped").getAttribute("title"), /no answer for 20 seconds/);
  });

  test(`${kind}: all services down`, async () => {
    const { page } = await open(() => json(503, { error: "down" }));
    await say(page, "hi");
    assert.match(await page.locator(".answer .bad").innerText(), /No free model answers right now[\s\S]*503 down/);
  });

  test(`${kind}: nothing asks for a key and no request carries one`, async () => {
    const seen = [], { page, context } = await open((b, host) => stream({ content: host }), { saved: JSON.stringify({ keys: { groq: "old" }, custom: { base: "http://localhost:1/v1", key: "old" } }) });
    context.on("request", (r) => seen.push(r.headers()));
    for (const id of ["#settings"]) {
      await page.click(id);
      assert.equal(await page.locator("dialog input[type=password]").count(), 0);
      assert.doesNotMatch(await page.locator("dialog").innerText(), /API key|paste|billing|upgrade/i);
      await page.getByRole("button", { name: "Close" }).click();
    }
    await say(page, "hi"); await page.reload(); await page.waitForTimeout(300);
    assert.ok(seen.length > 2); assert.ok(seen.every((h) => !h.authorization && !JSON.stringify(h).includes("old")));
  });

  test(`${kind}: paid models are neither shown nor asked, also when a free one becomes paid`, async () => {
    const { page, asked } = await open(() => stream({ content: "ok" }), { saved: JSON.stringify({ picks: ["kilo::paid"] }) });
    await page.locator("#picks [aria-pressed=true]", { hasText: "Auto" }).waitFor(); 
    assert.deepEqual(await row(page), ["Auto", "Qwen3.8 27B"]);
    await say(page, "hi");
    assert.deepEqual(asked.map((a) => a.model), ["kilo-auto/free"]);
  });

  test(`${kind}: a model that wants money is left alone for an hour`, async () => {
    const { page, asked } = await open((b) => b.model === "kilo-auto/free" ? json(402, { error: { message: "Payment required" } }) : stream({ content: "free" }));
    await say(page, "one"); await page.clock.install({ time: Date.now() + 10 * 60_000 }); await say(page, "two");
    assert.deepEqual(asked.map((a) => a.model), ["kilo-auto/free", "Qwen3.8-27B", "Qwen3.8-27B"]);
  });

  test(`${kind}: the other service answers when one is down`, async () => {
    const { page } = await open((b, host) => host === "api.kilo.ai" ? json(500, { error: "broken" }) : stream({ content: "from OVH" }), { models: (host) => host === "api.kilo.ai" ? json(500, { error: "broken" }) : null });
    await say(page, "hi");
    assert.equal(await page.locator(".text").innerText(), "from OVH"); assert.match(await page.locator(".answer header").innerText(), /OVHcloud/);
  });

  test(`${kind}: no network at all, then it is back`, async () => {
    const { page, context } = await open(() => stream({ content: "back" }));
    await context.setOffline(true); await context.route(/^https?:/, (r) => r.abort("internetdisconnected"));
    await say(page, "hi");
    await page.locator(".answer .bad").waitFor();
    await context.unroute(/^https?:/); await context.setOffline(false);
    await context.route(/^https?:/, (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers }) : r.fulfill(stream({ content: "back" })));
    await page.getByRole("button", { name: "Again" }).click();
    await page.locator(".text", { hasText: "back" }).waitFor(); assert.equal(await page.locator(".answer").count(), 1);
  });

  test(`${kind}: comparing keeps the columns apart, one may fail`, async () => {
    const picks = ["kilo::nvidia/nemotron-3-ultra:free", "ovh::Qwen3.8-27B", "kilo::v/sees:free"];
    const { page, asked } = await open((b) => b.model === "v/sees:free" ? json(500, { error: "broken" }) : stream({ content: `${b.model} ${b.messages.length}` }), { saved: JSON.stringify({ picks }) });
    await say(page, "one"); await say(page, "two");
    assert.equal(await page.locator(".many").count(), 2);
    assert.deepEqual(await page.locator(".many").last().locator(".text").allInnerTexts(), ["nvidia/nemotron-3-ultra:free 3", "Qwen3.8-27B 3", ""]);
    assert.equal(await page.locator(".many").last().locator(".bad").innerText(), "500 broken");
    const qwen = asked.filter((a) => a.model === "Qwen3.8-27B").at(-1); assert.equal(qwen.messages[1].content, "Qwen3.8-27B 1");
  });

  test(`${kind}: one row holds the strong models only; pressing one uses it, pressing Auto goes back`, async () => {
    const { page, asked, errors } = await open((b) => stream({ content: b.model }), { models: (host) => host === "api.kilo.ai" ? full() : null });
    await page.locator("#picks button", { hasText: "Beam" }).waitFor(); assert.deepEqual(await row(page), STRONG);
    await page.locator("#picks button", { hasText: "Intellect-4" }).click(); await say(page, "a"); assert.equal(asked[0].model, "prime-intellect/intellect-4:free"); assert.deepEqual(await pressed(page), ["Intellect-4"]);
    await page.locator("#picks button", { hasText: "Qwen3.8" }).click(); await say(page, "b"); assert.equal(asked[1].model, "Qwen3.8-27B"); assert.deepEqual(asked[1].messages.map((m) => m.content), ["a", "prime-intellect/intellect-4:free", "b"], "another model goes on with the same conversation");
    await page.reload(); await page.locator("#picks [aria-pressed=true]", { hasText: "Qwen3.8" }).waitFor(); await page.locator("#picks button", { hasText: "Auto" }).click(); await say(page, "c"); assert.equal(asked[2].model, "reflection/beam-contributor"); assert.deepEqual(errors, []);
  });

  test(`${kind}: the row stays one line and the page does not scroll sideways, whatever the width`, async () => {
    for (const locale of ["en-US", "zh-CN"]) for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 700], [1280, 720], [1440, 900], [1920, 1080], [2560, 1300]]) {
      const { page, context } = await open(() => stream({ content: "ok" }), { locale, viewport: { width, height }, models: (host) => host === "api.kilo.ai" ? full() : null }); await page.locator("#picks button", { hasText: "Beam" }).waitFor();
      for (const state of ["fresh", "talk"]) {
        if (state === "talk") { await page.fill("#input", "hi"); await page.press("#input", "Enter"); await page.locator(".text", { hasText: "ok" }).waitFor(); }
        const seen = await page.evaluate(() => { const box = (e) => e.getBoundingClientRect(), all = [...document.querySelectorAll("#picks button")], tops = new Set(all.map((b) => Math.round(box(b).top))), send = box(document.querySelector("#send")), compare = box(document.querySelector("#compare")); return { lines: tops.size, high: Math.max(...all.map((b) => box(b).height)), wide: document.documentElement.scrollWidth <= innerWidth, send: send.right <= innerWidth + 1 && send.bottom <= innerHeight + 1 && send.width > 60, compare: compare.right <= innerWidth && compare.width > 20, covered: box(document.querySelector("#picks")).right <= compare.left + 1, fits: document.querySelector("#picks").scrollWidth <= document.querySelector("#picks").clientWidth + 1 }; });
        assert.deepEqual({ ...seen, high: seen.high < 50, fits: seen.fits || width < 900 }, { lines: 1, high: true, wide: true, send: true, compare: true, covered: true, fits: true }, `${locale} ${width} ${state} ${JSON.stringify(seen)}`);
      }
      const last = page.locator("#picks button").last(); await last.click(); assert.equal(await last.getAttribute("aria-pressed"), "true", `the last model can be reached at ${width}`); await context.close();
    }
  });

  test(`${kind}: nothing on the empty page without a purpose`, async () => {
    const { page } = await open(() => stream({ content: "ok" }), { models: (host) => host === "api.kilo.ai" ? full() : null }); await page.locator("#picks button", { hasText: "Beam" }).waitFor();
    const words = () => page.evaluate(() => [...document.querySelectorAll("button, #notice, h1, h2, p, a")].filter((e) => e.checkVisibility() && !e.closest("#picks")).map((e) => e.innerText.trim() || e.title)); assert.deepEqual(await words(), ["Run locally ↗", "Settings", "Compare", "Attach a picture or text file", "Web + code", "Send", "Free, no account. The services may keep and train on what you send: nothing private."]);
    await say(page, "hi"); assert.deepEqual((await words()).slice(0, 4), ["New question", "Asked before1", "Run locally ↗", "Settings"]); assert.equal(await page.locator("#notice").isVisible(), false);
  });

  test(`${kind}: Compare: up to four models, at least one, and off again`, async () => {
    const { page, asked } = await open((b) => stream({ content: b.model }), { models: (host) => host === "api.kilo.ai" ? full() : null }); await page.locator("#picks button", { hasText: "Beam" }).waitFor(); const press = (name) => page.locator("#picks button", { hasText: name }).click();
    await page.click("#compare"); await press("Auto"); assert.deepEqual(await pressed(page), ["Auto"], "one always stays");
    for (const name of ["Beam", "Particle", "Qwen", "Intellect"]) await press(name); assert.deepEqual(await pressed(page), ["Auto", "Beam 1.0", "Particle-1", "Qwen3.8 27B"]);
    await press("Auto"); await say(page, "hi"); assert.deepEqual(await page.locator(".many .text").allInnerTexts(), ["reflection/beam-contributor", "particle-ai/particle-1:free", "Qwen3.8-27B"]);
    await page.reload(); assert.equal((await pressed(page)).length, 3); await page.click("#compare"); assert.deepEqual(await pressed(page), ["Beam 1.0"]); await say(page, "alone"); assert.equal(asked.length, 4);
  });

  test(`${kind}: the keyboard keeps its place in the row`, async () => {
    const { page } = await open(() => stream({ content: "ok" })); const qwen = page.locator("#picks button", { hasText: "Qwen" }); await qwen.focus(); await page.keyboard.press("Enter"); assert.equal(await page.evaluate(() => document.activeElement.textContent), "Qwen3.8 27B"); assert.deepEqual(await pressed(page), ["Qwen3.8 27B"]);
  });

  const kiloFull = (host) => host === "api.kilo.ai" ? full() : null, press = (page, name) => page.locator("#picks button", { hasText: name }).click();
  test(`${kind}: in a comparison each model keeps its own answers, also when one leaves or comes back`, async () => {
    const { page, asked } = await open((b) => stream({ content: `I am ${b.model}` }), { models: kiloFull }); await page.locator("#picks button", { hasText: "Beam" }).waitFor();
    await press(page, "Beam"); await page.click("#compare"); await press(page, "Qwen"); await press(page, "Intellect"); await say(page, "one"); await press(page, "Beam"); await say(page, "two"); await press(page, "Beam"); await say(page, "three");
    for (const a of asked.slice(3)) { const own = a.messages.filter((m) => m.role === "assistant").map((m) => m.content); if (/beam/.test(a.model) && own.length === 2) assert.equal(own[0], `I am ${a.model}`); else assert.ok(own.every((x) => x === `I am ${a.model}`), `${a.model}: ${own}`); }
  });

  test(`${kind}: a chosen model is asked before the lists have arrived and when they fail, under its own name`, async () => {
    const { page, asked } = await open((b) => stream({ content: b.model }), { saved: JSON.stringify({ picks: ["kilo::prime-intellect/intellect-4:free"] }), models: (host) => host === "api.kilo.ai" ? json(500, { error: "down" }) : null });
    assert.deepEqual(await pressed(page), ["Intellect-4"]); await say(page, "hi"); assert.equal(asked[0].model, "prime-intellect/intellect-4:free"); assert.equal(await page.locator(".answer header b").innerText(), "Intellect-4");
  });

  test(`${kind}: a server of one's own that is removed leaves the row`, async () => {
    const { page, asked } = await open((b) => stream({ content: b.model }), { saved: JSON.stringify({ custom: { base: "http://localhost:11434/v1" }, picks: ["custom::llama4"] }), models: (host) => host === "localhost:11434" ? json(200, { data: [{ id: "llama4" }] }) : null });
    assert.deepEqual(await pressed(page), ["llama4"]); await page.click("#settings"); await page.getByLabel(/^Address/).fill(""); await page.getByRole("button", { name: "Save", exact: true }).click(); await page.getByRole("button", { name: "Close" }).click();
    assert.deepEqual(await pressed(page), ["Auto"]); await say(page, "hi"); assert.equal(asked[0].model, "kilo-auto/free");
  });

  test(`${kind}: a list that arrives during an answer fills the row; look and language can change meanwhile`, async () => {
    let list, answer; const { page } = await open(async () => { await new Promise((r) => { answer = r; }); return stream({ content: "whole answer" }); }, { models: kiloFull });
    await page.context().route(/kilo.*\/models$/, async (r) => { await new Promise((go) => { list = go; }); await r.fulfill(full()); }); await page.reload(); await page.fill("#input", "hi"); await page.press("#input", "Enter"); await page.locator(".pulse").waitFor(); assert.ok(!(await row(page)).includes("Intellect-4"));
    list(); await page.locator("#picks button", { hasText: "Intellect-4" }).waitFor(); await page.click("#settings"); await page.getByLabel("Language").selectOption("zh"); await page.getByRole("button", { name: "关闭" }).click(); await page.waitForTimeout(300); answer(); await page.locator(".text", { hasText: "whole answer" }).waitFor(); assert.equal(await page.locator(".live").count(), 0);
  });

  test(`${kind}: the row: the chosen one is in sight, the wheel moves it, it has a name, nothing twice`, async () => {
    const { page, asked } = await open((b) => stream({ content: "ok" }), { viewport: { width: 390, height: 800 }, saved: JSON.stringify({ picks: ["ovh::Qwen3.8-27B", "ovh::Qwen3.8-27B"] }), models: kiloFull }); await page.locator("#picks button", { hasText: "Beam" }).waitFor();
    const at = () => page.evaluate(() => { const row = document.querySelector("#picks").getBoundingClientRect(), b = document.querySelector("#picks [aria-pressed=true]").getBoundingClientRect(); return b.left >= row.left - 1 && b.right <= row.right + 1; }); assert.ok(await at()); assert.equal(await page.getAttribute("#compare", "aria-pressed"), "false");
    await page.locator("#picks").hover(); await page.mouse.wheel(0, -2000); await page.waitForFunction(() => document.querySelector("#picks").scrollLeft === 0); assert.equal(await page.getByRole("group", { name: "Models" }).count(), 1); await say(page, "hi"); assert.equal(asked.length, 1);
  });

  test(`${kind}: with tools on, or with a long question, Auto passes over the service that takes neither`, async () => {
    const only = (b) => b.model === "reflection/beam-contributor" ? json(429, { error: { message: "limit" } }) : stream({ content: "ok" }), one = await open(only, { tools: true, models: kiloFull }); await say(one.page, "hi"); assert.deepEqual(one.asked.map((a) => a.model), ["reflection/beam-contributor", "prime-intellect/intellect-4:free"]);
    const two = await open(only, { models: kiloFull }); await say(two.page, "word ".repeat(300)); assert.deepEqual(two.asked.map((a) => a.model), ["reflection/beam-contributor", "prime-intellect/intellect-4:free"]);
  });

  test(`${kind}: one silent service costs 20 seconds, not 20 for each of its models`, async () => {
    const { page, asked } = await open((b, host) => host === "api.kilo.ai" ? new Promise(() => {}) : stream({ content: "awake" }), { tools: true, models: kiloFull }); await page.clock.install(); await page.fill("#input", "hi"); await page.press("#input", "Enter"); await page.locator(".pulse").waitFor();
    for (let i = 0; i < 24; i++) { await page.clock.runFor(1000); await page.waitForTimeout(20); } await page.locator(".text", { hasText: "awake" }).waitFor({ timeout: 3000 }); assert.deepEqual(asked.map((a) => a.host.split(".")[1]), ["kilo", "endpoints"]);
  });

  test(`${kind}: the row stays where the person has moved it`, async () => {
    const { page } = await open(() => stream({ content: "ok" }), { viewport: { width: 390, height: 800 }, models: kiloFull }); await page.locator("#picks button", { hasText: "Beam" }).waitFor(); await page.click("#compare"); await page.locator("#picks").hover(); await page.mouse.wheel(0, 2000); await press(page, "Qwen");
    assert.deepEqual(await pressed(page), ["Auto", "Qwen3.8 27B"]); assert.ok(await page.evaluate(() => document.querySelector("#picks").scrollLeft > 50));
  });

  test(`${kind}: the list of a server that was removed meanwhile is thrown away`, async () => {
    let list; const { page, errors } = await open((b) => stream({ content: b.model }), { saved: JSON.stringify({ custom: { base: "http://localhost:11434/v1" } }), models: (host) => host === "localhost:11434" ? json(200, { data: [{ id: "llama4" }] }) : null });
    await page.context().route(/11434.*models$/, async (r) => { await new Promise((go) => { list = go; }); await r.fulfill(json(200, { data: [{ id: "llama4" }] })); }); await page.reload(); await page.waitForTimeout(300);
    await page.click("#settings"); await page.getByLabel(/^Address/).fill(""); await page.getByRole("button", { name: "Save", exact: true }).click(); await page.getByRole("button", { name: "Close" }).click(); list(); await page.waitForTimeout(300); await press(page, "Qwen"); assert.deepEqual(await pressed(page), ["Qwen3.8 27B"]); assert.ok(!(await row(page)).includes("llama4")); assert.deepEqual(errors, []);
  });

  test(`${kind}: too long for the only model that sees: said so`, async () => {
    const { page, asked } = await open(() => stream({ content: "ok" }), { models: (host) => host === "api.kilo.ai" ? json(200, { data: [{ id: "a", isFree: true }] }) : null }); await page.setInputFiles("#file", { name: "dot.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }); await page.locator(".file img").waitFor();
    await say(page, "word ".repeat(300)); assert.match(await page.locator(".answer .bad").innerText(), /too long/); assert.equal(asked.length, 0);
  });

  test(`${kind}: when all others are full, the reserve answers, without a key`, async () => {
    const { page, asked } = await open((b, host) => host === "api.jarvisclaw.ai" ? stream({ content: "reserve" }) : json(429, { error: { message: "limit" } })); await say(page, "hi");
    assert.equal(await page.locator(".text").innerText(), "reserve"); assert.match(await page.locator(".answer header").innerText(), /JarvisClaw/); const { host, key, model } = asked.at(-1); assert.deepEqual([host, key, model], ["api.jarvisclaw.ai", undefined, "auto/free"]); assert.ok(asked.slice(0, -1).every((a) => a.host !== host));
  });

  test(`${kind}: an answer that breaks off is kept, with the reason`, async () => {
    const half = stream({ content: "half an ans" });
    const { page, asked } = await open(() => ({ ...half, body: half.body.replace("data: [DONE]", 'data: {"error":{"message":"provider went away","code":502}}') }));
    await say(page, "hi");
    assert.equal(await page.locator(".text").innerText(), "half an ans"); assert.equal(await page.locator(".bad").innerText(), "provider went away"); assert.equal(asked.length, 1);
  });

  test(`${kind}: an empty answer and an error inside the stream are skipped`, async () => {
    const { page, asked } = await open((b) => b.model === "kilo-auto/free" ? stream({}) : b.model === "Qwen3.8-27B" ? { ...stream(), body: 'data: {"error":{"message":"overloaded"}}\n\n' } : stream({ content: "third" }));
    await say(page, "hi");
    assert.equal(await page.locator(".text").innerText(), "third"); assert.equal(asked.length, 3); assert.match(await page.locator(".under").last().innerText(), /2 was busy/);
  });

  test(`${kind}: leaving a chat while it answers disturbs nothing`, async () => {
    const { page } = await open(async (b) => { if (b.messages[0].content === "slow") await new Promise((r) => setTimeout(r, 1200)); return stream({ content: `for ${b.messages[0].content}` }); });
    await page.fill("#input", "slow"); await page.press("#input", "Enter"); await page.locator(".pulse").waitFor();
    await page.click("#new"); await say(page, "quick"); await page.waitForTimeout(1500);
    assert.deepEqual(await page.locator(".text").allInnerTexts(), ["for quick"]);
    await page.click("#menu"); await page.locator("#chats button", { hasText: "slow" }).first().click();
    assert.equal(await page.locator(".bubble").innerText(), "slow"); assert.equal(await page.locator("#send").innerText(), "Send");
  });

  test(`${kind}: a chat deleted while it answers stays deleted`, async () => {
    const { page } = await open(async () => { await new Promise((r) => setTimeout(r, 800)); return stream({ content: "late" }); });
    await page.fill("#input", "gone"); await page.press("#input", "Enter"); await page.locator(".pulse").waitFor();
    await page.click("#menu"); await page.locator("#chats button").last().click(); await page.locator("dialog .main").click(); await page.waitForTimeout(1200); await page.reload(); await page.waitForTimeout(200);
    assert.equal(await page.locator("#chats > div").count(), 0);
  });

  test(`${kind}: two quick presses of Enter send one message`, async () => {
    const { page, asked } = await open(() => stream({ content: "ok" }));
    await page.fill("#input", "once"); await page.evaluate(() => { const i = document.querySelector("#input"), press = () => i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); press(); press(); });
    await page.locator(".text", { hasText: "ok" }).waitFor(); assert.equal(asked.length, 1); assert.equal(await page.locator(".bubble").count(), 1);
  });

  test(`${kind}: Enter while typing Chinese and Shift+Enter do not send`, async () => {
    const { page, asked } = await open(() => stream({ content: "ok" }));
    await page.fill("#input", "ni"); await page.evaluate(() => document.querySelector("#input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true })));
    await page.press("#input", "Shift+Enter"); await page.keyboard.type("hao");
    assert.equal(await page.inputValue("#input"), "ni\nhao"); assert.equal(asked.length, 0);
  });

  test(`${kind}: backup goes out and comes back in another browser`, async () => {
    const first = await open(() => stream({ content: "keep **me**" })); await say(first.page, "remember");
    await first.page.click("#settings");
    const [download] = await Promise.all([first.page.waitForEvent("download"), first.page.getByRole("button", { name: "Save all chats to a file" }).click()]);
    const second = await open(() => stream({ content: "x" })); await second.page.click("#settings");
    await second.page.locator("dialog input[type=file]").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
    await second.page.getByText("This is not a nokey backup.").waitFor();
    await second.page.locator("dialog input[type=file]").setInputFiles(await download.path());
    await second.page.click("#menu"); await second.page.locator("#chats button", { hasText: "remember" }).first().click(); assert.equal(await second.page.locator(".text strong").innerText(), "me");
  });

  test(`${kind}: a damaged backup cannot break the page`, async () => {
    const { page, errors } = await open(() => stream({ content: "ok" })); await page.click("#settings");
    await page.locator("dialog input[type=file]").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ nokey: 1, chats: [{ id: "a", title: "t", changed: 1, turns: [{ role: "assistant" }, { role: "user" }] }] })) });
    await page.getByText("This is not a nokey backup.").waitFor(); assert.equal(await page.locator("#chats > div").count(), 0); assert.deepEqual(errors, []);
  });

  test(`${kind}: a chat is saved as Markdown`, async () => {
    const { page } = await open(() => stream({ content: "**bold**" })); await say(page, "a/b?"); await page.click("#settings");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save as Markdown" }).click()]);
    assert.match(download.suggestedFilename(), /^a[ _]b[ _]\.md$/); const { readFile } = await import("node:fs/promises"); assert.match(await readFile(await download.path(), "utf8"), /> a\/b\?\n\n\*\*Auto Free\*\*\n\n\*\*bold\*\*/);
  });

  test(`${kind}: own server, without a key, also after a reload`, async () => {
    const { page, asked } = await open((b, host) => stream({ content: host }), { models: (host) => host === "localhost:11434" ? json(200, { data: [{ id: "llama4" }] }) : null });
    await page.click("#settings"); await page.getByLabel(/^Address/).fill("http://localhost:11434/v1/"); await page.getByRole("button", { name: "Save", exact: true }).click(); await page.locator(".service").last().getByText("1 model", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Close" }).click(); await page.reload();
    await page.locator("#picks button", { hasText: "llama4" }).click(); await say(page, "hi");
    assert.equal(await page.locator(".text").innerText(), "localhost:11434"); assert.equal(asked[0].key, undefined);
    await page.click("#settings"); await page.getByLabel(/^Address/).fill("not an address"); await page.getByRole("button", { name: "Save", exact: true }).click(); await page.locator(".service .bad").waitFor();
  });

  test(`${kind}: instructions, dark look and language are kept`, async () => {
    const { page, asked } = await open(() => stream({ content: "ok" })); await page.click("#settings");
    await page.getByLabel("Instructions for every chat").fill("Be brief."); await page.getByLabel("Look").selectOption("dark"); await page.getByLabel("Language").selectOption("zh"); await page.getByRole("button", { name: "关闭" }).click();
    await page.reload(); assert.ok(await page.evaluate(() => document.documentElement.classList.contains("dark") && document.documentElement.lang === "zh"));
    await page.fill("#input", "hi"); await page.press("#input", "Enter"); await page.locator(".text", { hasText: "ok" }).waitFor();
    assert.deepEqual(asked[0].messages[0], { role: "system", content: "Be brief." });
  });

  test(`${kind}: the page works without the lists of models`, async () => {
    const { page, asked, errors } = await open(() => stream({ content: "ok" }), { models: () => ({ status: 200, headers, body: "<html>maintenance</html>" }) });
    await say(page, "hi"); assert.equal(await page.locator(".text").innerText(), "ok"); assert.equal(asked[0].model, "reflection/beam-contributor"); assert.deepEqual(errors, []);
  });

  test(`${kind}: damaged settings do not leave an empty page`, async () => {
    for (const saved of ["{broken", "null", '{"picks":[]}', '{"picks":"x","custom":5}']) { const { page } = await open(() => stream({ content: "ok" }), { saved }); await say(page, "hi"); assert.equal(await page.locator(".text").innerText(), "ok", saved); }
  });

  test(`${kind}: chatting works when the browser refuses to store anything`, async () => {
    const { page } = await open(() => stream({ content: "ok" }), { prepare: () => { IDBFactory.prototype.open = () => { throw new DOMException("denied", "SecurityError"); }; Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; } });
    await say(page, "one"); await say(page, "two");
    assert.deepEqual(await page.locator(".text").allInnerTexts(), ["ok", "ok"]); await page.getByText("cannot keep chats").waitFor();
  });

  test(`${kind}: large text files are refused, a pasted picture is taken`, async () => {
    const { page } = await open(() => stream({ content: "ok" }));
    await page.setInputFiles("#file", { name: "big.txt", mimeType: "text/plain", buffer: Buffer.alloc(300_000, "a") }); await page.getByText("big.txt is larger than 200 KB").waitFor();
    await page.evaluate(async () => { const c = document.createElement("canvas"); c.width = 4000; c.height = 10; const blob = await new Promise((r) => c.toBlob(r)), data = new DataTransfer(); data.items.add(new File([blob], "p.png", { type: "image/png" })); const e = new Event("paste", { cancelable: true, bubbles: true }); e.clipboardData = data; document.querySelector("#input").dispatchEvent(e); });
    await page.locator(".file img").waitFor(); assert.equal(await page.locator(".file img").evaluate((i) => i.decode().then(() => i.naturalWidth)), 1536);
    await page.locator(".file button").click(); assert.equal(await page.locator(".file").count(), 0);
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

  test(`${kind}: a game that keeps a high score runs, though the frame may not store anything`, async () => {
    const game = "<!doctype html><title>g</title><p id=x></p><script>const best = Number(localStorage.getItem('best') || 0); localStorage.setItem('best', best + 7); localStorage.other = 1; sessionStorage.setItem('a', 'b'); document.querySelector('#x').textContent = 'best ' + localStorage.getItem('best') + ' ' + localStorage.length + ' ' + document.compatMode + ' ' + Object.keys(localStorage) + ' ' + ('best' in localStorage) + ' ' + ('none' in localStorage);</script>";
    const { page } = await open(() => stream({ content: "```html\n" + game + "\n```" })); await say(page, "game"); await page.getByRole("button", { name: "Run", exact: true }).click(); await page.frameLocator("iframe").getByText("best 7 2 CSS1Compat best,other true false").waitFor({ timeout: 5000 }); assert.equal(await page.evaluate(() => localStorage.getItem("best")), null);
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

  test(`${kind}: an address ends where Chinese text begins`, async () => {
    const { page } = await open(() => stream({ content: "专利（https://example.org/a_b?c=1），并于3月成功。见https://example.org/x。然后https://example.org/y并且" })); await say(page, "hi");
    assert.deepEqual(await page.locator(".text a").evaluateAll((all) => all.map((a) => [a.getAttribute("href"), a.textContent])), ["a_b?c=1", "x", "y"].map((x) => Array(2).fill(`https://example.org/${x}`)));
  });

  test(`${kind}: formulas are drawn, money and code are not`, async () => {
    const text = String.raw`设
$$A=\begin{pmatrix}1&5&3\\ 2&-3&1\end{pmatrix},\quad B=\begin{pmatrix}2&-3&5\\
-1&4&-2\\ 3&-1&1\end{pmatrix}$$

$A$ 是 $2\times 3$，按 $C_{ij}=\sum_k A_{ik}B_{kj}$ 计算，**即 $x*y$**。

\[ \frac{1}{2} \]

- item \(\sqrt{2}\)
- $$\int_0^1 x\,dx$$

\begin{align}a&=b\\c&=d\end{align}

It costs $5 and $10, or $5-$10; ${"`"}$HOME/$x$${"`"}; broken $\frac{1$ stays; <img src=x onerror=alert(1)> $\href{javascript:alert(1)}{x}$.`;
    const { page, errors } = await open(() => stream({ content: text })); await say(page, "hi"); const box = page.locator(".text");
    assert.equal(await box.locator("div.formula math").count(), 4); assert.equal(await box.locator("div.formula").first().locator("mtr").count(), 5); assert.deepEqual((await box.locator("span.formula annotation").allTextContents()).slice(0, 5), []); assert.equal(await box.locator("p:not(:last-child) .formula, li span.formula").count(), 5); assert.ok(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check("16px Temml"); })); assert.equal(await box.locator("li .formula").count(), 2);
    const last = await box.locator("> p").last().innerText(); assert.ok(last.startsWith("It costs $5 and $10, or $5-$10; $HOME/$x$; broken $\\frac{1$ stays; <img"), last); assert.equal(await box.locator("img, [href]").count(), 0);
    const size = await box.locator("div.formula math").first().boundingBox(); assert.ok(size.height > 50 && size.width > 200, JSON.stringify(size)); assert.deepEqual(errors, []);
  });

  test(`${kind}: stop, edit, delete, Chinese, phone`, async () => {
    const { page, asked } = await open(async (b) => { if (b.messages[0].content === "slow") await new Promise((r) => setTimeout(r, 3000)); return stream({ content: "done" }); }, { locale: "zh-CN", viewport: { width: 390, height: 800 } });
    assert.equal(await page.getAttribute("#input", "placeholder"), "直接问。"); await page.getByText("免费，不用注册").waitFor();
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
    await page.keyboard.press("Escape"); await page.locator("body.fresh").waitFor();
    await page.waitForFunction(() => !document.querySelector("#chats div"));
  });
}
