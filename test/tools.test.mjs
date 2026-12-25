// The model uses tools: played services, the finished file, real browsers.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import * as engines from "playwright";
const address = pathToFileURL("nokey.html").href, headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "retry-after" };
const stream = (...deltas) => ({ status: 200, headers: { ...headers, "content-type": "text/event-stream" }, body: `${deltas.map((delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`).join("")}data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: deltas.some((d) => d.tool_calls) ? "tool_calls" : "stop" }] })}\n\ndata: [DONE]\n\n` });
const use = (name, input, before) => stream(...(before ? [{ content: before }] : []), { tool_calls: [{ index: 0, id: "call_1", type: "function", "function": { name, arguments: JSON.stringify(input) } }] });
const json = (status, body, more = {}) => ({ status, headers: { ...headers, ...more, "content-type": "application/json" }, body: JSON.stringify(body) });
const found = (text) => json(200, { jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text }] } });
const page1 = found(JSON.stringify({ results: [{ title: "Looms", url: "https://looms.example/a", excerpts: ["Cartwright, 1785"] }] }));

for (const kind of (process.env.BROWSERS || "chromium").split(",")) {
  let browser; before(async () => { browser = await engines[kind].launch(); }); after(() => browser.close());
  // `model(body)` answers for the models, `web(host, body, url)` for everything else.
  async function open(model, web = () => json(500, {})) {
    const context = await browser.newContext({ locale: "en-US" }), page = await context.newPage(), asked = [], fetched = [], errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    await context.route(/^https?:/, async (route) => {
      const r = route.request(), url = new URL(r.url()); if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith("/models")) return route.fulfill(json(200, { data: url.host.endsWith("ovh.net") ? [{ id: "Qwen3.8-27B" }] : [{ id: "kilo-auto/free", name: "Auto Free", isFree: true }, { id: "upstage/solar-mini-4-5-free", name: "Solar", isFree: true }] }));
      const body = r.postDataJSON(); if (url.pathname.endsWith("/chat/completions")) { asked.push({ host: url.host, ...body }); return route.fulfill(await model(body, asked.length)); }
      fetched.push({ host: url.host, body, key: r.headers().authorization }); return route.fulfill(await web(url.host, body, url));
    });
    await page.goto(address); return { page, asked, fetched, errors, context };
  }
  const say = async (page, text) => { await page.fill("#input", text); await page.press("#input", "Enter"); await page.waitForFunction(() => document.querySelector("#send").textContent === "Send"); };
  const last = (body) => body.messages.at(-1);

  test(`${kind}: the model searches, the page shows it, the answer uses it`, async () => {
    const { page, asked, fetched, errors } = await open((b) => last(b).role === "tool" ? stream({ content: `Found: ${/Cartwright, \d+/.exec(last(b).content)[0]}` }) : use("web_search", { query: "power loom" }, "Let me look."), () => page1);
    await say(page, "who made the power loom?"); assert.equal(await page.locator(".text").innerText(), "Found: Cartwright, 1785");
    assert.match(await page.locator(".steps summary").innerText(), /Searched the web power loom/); assert.equal(fetched[0].host, "search.parallel.ai"); assert.equal(fetched[0].key, undefined);
    assert.ok(asked[0].tools.some((x) => x["function"].name === "web_search")); assert.match(asked[0].messages[0].content, /Today is 20\d\d-/);
    await page.reload(); await page.locator("#chats button").first().click(); assert.equal(await page.locator(".steps summary").count(), 1); assert.deepEqual(errors, []);
  });
  test(`${kind}: a full search service is replaced by the other`, async () => {
    const { page, fetched } = await open((b) => last(b).role === "tool" ? stream({ content: last(b).content }) : use("web_search", { query: "x" }), (host) => host === "mcp.exa.ai" ? found("from Exa") : json(429, { error: { message: "full" } }));
    await say(page, "x"); assert.equal(await page.locator(".text").innerText(), "from Exa"); assert.deepEqual(fetched.map((f) => f.host), ["search.parallel.ai", "mcp.exa.ai"]);
  });
  test(`${kind}: another model goes on with what was already found`, async () => {
    const { page, asked, fetched } = await open((b, n) => n === 1 ? use("web_search", { query: "loom" }) : n === 2 ? json(429, { error: { message: "limit" } }) : stream({ content: last(b).content.includes("Cartwright") ? "still known" : "lost" }), () => page1);
    await page.evaluate(() => 0); await say(page, "loom"); assert.equal(await page.locator(".text").innerText(), "still known"); assert.equal(fetched.length, 1); assert.notEqual(asked[2].model, asked[1].model);
  });
  test(`${kind}: code runs, without network and without the page`, async () => {
    const codes = ["17 * 23", "const a = [3, 1, 2]; a.sort(); return a.join()", "console.log('hi'); return (await fetch('https://example.com/x')).status", "return parent.document.title", "return localStorage.nokey"], outs = [];
    for (const code of codes) { const { page, fetched } = await open((b) => last(b).role === "tool" ? stream({ content: `got ${last(b).content}` }) : use("run_code", { code })); await say(page, "go"); outs.push((await page.locator(".text").innerText()).replace(/\s+/g, " ")); assert.equal(fetched.length, 0); }
    assert.deepEqual(outs.slice(0, 2), ["got 391", "got 1,2,3"]); assert.match(outs[2], /got hi .*Error/); assert.match(outs[3], /Error/); assert.match(outs[4], /Error/);
  });
  test(`${kind}: a long file is not sent; the model finds the line in it`, async () => {
    const { page, asked } = await open((b) => last(b).role === "tool" ? stream({ content: /Lindgren \d+/.exec(last(b).content)[0] }) : use("search_files", { words: "Lindgren" }));
    const long = `${"nothing here\n".repeat(4000)}Invoice Lindgren 4471\n${"nothing here\n".repeat(4000)}`; await page.setInputFiles("#file", { name: "bills.txt", mimeType: "text/plain", buffer: Buffer.from(long) }); await page.locator("#files .file").waitFor();
    await say(page, "which number?"); assert.equal(await page.locator(".text").innerText(), "Lindgren 4471"); assert.ok(JSON.stringify(asked[0]).length < 9000);
  });
  test(`${kind}: a model that always wants a tool has to answer in the end`, async () => {
    const { page, asked } = await open((b) => b.tools?.length ? use("run_code", { code: "1" }) : stream({ content: "enough" })); await say(page, "loop"); assert.equal(await page.locator(".text").innerText(), "enough"); assert.equal(asked.length, 9);
  });
  test(`${kind}: a model without tools still answers; tools can be switched off`, async () => {
    const { page, asked } = await open((b) => b.tools?.length ? json(400, { error: { message: "this model does not support tools" } }) : stream({ content: "plain" })); await say(page, "a"); assert.equal(await page.locator(".text").innerText(), "plain"); assert.equal(asked[0].model, asked[1].model);
    await page.click("#tools"); await say(page, "b"); assert.ok(!asked.at(-1).tools?.length); assert.equal(asked.at(-1).messages[0].role, "user"); await page.reload(); assert.equal(await page.locator("#tools").getAttribute("aria-pressed"), "false");
  });
}
