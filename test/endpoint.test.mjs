// The endpoint between a tool and services that are full, silent, broken or fine. The services here are small servers on this computer.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer, request as rawRequest } from "node:http";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createEndpoint } from "../src/endpoint.js";
import { localOnly, providers, readModels } from "../src/providers.js";

const listen = (server) => new Promise((ready) => server.listen(0, "127.0.0.1", () => ready(`http://127.0.0.1:${server.address().port}`)));
const chunk = (delta, more = {}) => `data: ${JSON.stringify({ model: "real-one", choices: [{ index: 0, delta }], ...more })}\n\n`;
const json = (r, status, value, headers = {}) => { r.writeHead(status, { "content-type": "application/json", ...headers }); r.end(JSON.stringify(value)); };
const stream = (r, ...parts) => { if (!r.headersSent) r.writeHead(200, { "content-type": "text/event-stream" }); for (const p of parts) r.write(p); r.end("data: [DONE]\n\n"); };
// models: { id: { answer(response, body), ...facts } }
async function world(t, models, options = {}) {
  const asked = [], upstream = createServer(async (q, r) => {
    if (q.url === "/models") return json(r, 200, { data: Object.entries(models).map(([id, { answer, ...facts }]) => ({ id, context_length: 100_000, supported_parameters: ["tools"], ...facts })) });
    let text = ""; for await (const part of q) text += part; const body = JSON.parse(text); asked.push({ body, headers: q.headers }); models[body.model].answer(r, body, q);
  });
  const base = await listen(upstream), order = Object.keys(models), service = { id: "s", name: "S", base, free: () => true, best: order.map((id) => new RegExp(`^${id}$`)) }, endpoint = createEndpoint({ services: [service], patience: 400, ...options }), address = await listen(endpoint);
  t.after(() => { for (const s of [upstream, endpoint]) { s.close(); s.closeAllConnections(); } });
  const ask = (body, headers = {}) => fetch(`${address}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ model: "auto", messages: [{ role: "user", content: "hi" }], ...body }) });
  return { ask, asked, address, names: () => asked.map((a) => a.body.model) };
}
const fine = { answer: (r, b) => (b.stream ? stream(r, ": wait\n\n", chunk({ role: "assistant", content: "" }), chunk({ content: "hel" }), chunk({ content: "lo" })) : json(r, 200, { model: "real-one", choices: [{ message: { role: "assistant", content: "hello" } }] })) };
const bad = {
  full: { answer: (r) => json(r, 429, { error: { message: "limit" } }, { "retry-after": "60" }) }, silent: { answer: () => {} },
  sorry: { answer: (r, b) => (b.stream ? stream(r, `data: ${JSON.stringify({ error: { message: "overloaded", code: 502 } })}\n\n`) : json(r, 200, { error: { message: "overloaded" } })) },
  empty: { answer: (r, b) => (b.stream ? stream(r, chunk({ role: "assistant", content: "" })) : json(r, 200, { choices: [{ message: { content: "" } }] })) }, cut: { answer: (r) => r.destroy() },
};

for (const streamed of [true, false]) test(`auto passes over models that are full, silent, broken or empty (${streamed ? "streamed" : "whole"})`, async (t) => {
  const { ask, names } = await world(t, { ...bad, fine }), r = await ask({ stream: streamed }); assert.equal(r.status, 200); assert.equal(r.headers.get("x-nokey-model"), "real-one");
  const text = await r.text(); if (streamed) { assert.match(text, /^: wait\n\n[\s\S]*"hel"[\s\S]*"lo"[\s\S]*\[DONE\]\n\n$/); assert.equal(text.match(/"hel"/g).length, 1); } else assert.equal(JSON.parse(text).choices[0].message.content, "hello");
  assert.deepEqual(names(), ["full", "silent", "sorry", "empty", "cut", "fine"]); await (await ask({ stream: streamed })).text(); assert.deepEqual(names().slice(6), ["fine"], "the others rest");
});
test("tool calls, tools and settings go through unchanged; no key is passed on", async (t) => {
  const call = { tool_calls: [{ index: 0, id: "c1", function: { name: "look", arguments: "{}" } }] }, { ask, asked } = await world(t, { one: { answer: (r) => stream(r, chunk(call)) } }), tools = [{ type: "function", function: { name: "look", parameters: {} } }];
  const text = await (await ask({ stream: true, tools, temperature: 0.2, max_tokens: 999_999_999 }, { authorization: "Bearer secret" })).text(); assert.ok(text.includes(JSON.stringify(call.tool_calls)));
  assert.deepEqual(asked[0].body.tools, tools); assert.equal(asked[0].body.temperature, 0.2); assert.equal(asked[0].body.max_tokens, 8192); assert.equal(asked[0].headers.authorization, undefined);
});
test("only a model that can take the question is asked", async (t) => {
  const { ask, names } = await world(t, { small: { ...fine, context_length: 50 }, noTools: { ...fine, supported_parameters: [] }, blind: fine, seeing: { ...fine, architecture: { input_modalities: ["text", "image"] } } });
  await (await ask({})).text(); await (await ask({ messages: [{ role: "user", content: "word ".repeat(100) }] })).text(); await (await ask({ messages: [{ role: "user", content: "word ".repeat(100) }], tools: [{ type: "function" }] })).text(); await (await ask({ messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: `data:image/png;base64,${"A".repeat(600_000)}` } }] }] })).text();
  assert.deepEqual(names(), ["small", "noTools", "blind", "seeing"]); const long = await ask({ messages: [{ role: "user", content: "word ".repeat(100_000) }] }); assert.equal(long.status, 503); assert.match((await long.json()).error.message, /too long/);
});
test("a chosen model is asked alone, and its error arrives", async (t) => {
  const { ask, names } = await world(t, { full: bad.full, fine }); const r = await ask({ model: "s/full" }); assert.equal(r.status, 429); assert.equal(r.headers.get("retry-after"), "60"); assert.match((await r.json()).error.message, /free allowance/); assert.equal((await ask({ model: "fine" })).status, 200); assert.equal((await ask({ model: "gpt-9" })).status, 404); assert.deepEqual(names(), ["full", "fine"]);
});
test("the person's own order for auto", async (t) => { const { ask, names } = await world(t, { a: fine, b: fine, c: bad.full }, { only: ["s/c", "b"] }); await (await ask({})).text(); assert.deepEqual(names(), ["c", "b"]); });
test("everything full: said at once and plainly, without the services' advertisements, and the tool does not go on trying in silence", async (t) => {
  const advert = { answer: (r) => json(r, 429, { error: { message: "Sign up, or top up $5 now" } }) }, { ask, address } = await world(t, { full: advert, empty: bad.empty });
  for (const r of [await ask({}), await claude(address, {}), await ask({ model: "full" })]) { assert.equal(r.status, 429); assert.equal(r.headers.get("x-should-retry"), "false"); const { error } = await r.json(); assert.match(error.message, /free allowance/); assert.doesNotMatch(error.message, /Sign up|\$/); }
});
test("a web page or another address cannot use it", async (t) => {
  const { ask, names, address } = await world(t, { fine }); assert.equal((await ask({}, { origin: "https://example.com" })).status, 403); assert.equal((await ask({}, { origin: "null" })).status, 403);
  const status = await new Promise((done) => rawRequest(`${address}/v1/models`, { headers: { host: "evil.example" } }, (r) => { r.resume(); done(r.statusCode); }).end()); assert.equal(status, 403); assert.deepEqual(names(), []);
});
test("when the tool hangs up, the service is no longer kept busy", async (t) => {
  let closed; const ended = new Promise((r) => { closed = r; }), { ask } = await world(t, { slow: { answer: (r) => { r.on("close", closed); r.writeHead(200); r.write(chunk({ content: "a" })); } } }), r = await ask({ stream: true }); await r.body.cancel(); await ended;
});
test("a question that is not one", async (t) => { const { address } = await world(t, { fine }), post = (body) => fetch(`${address}/v1/chat/completions`, { method: "POST", body }); assert.equal((await post("{")).status, 400); assert.equal((await post("{}")).status, 400); assert.equal((await fetch(`${address}/else`)).status, 404); });
test("the page itself is at the same address, by both names of this computer", async (t) => {
  const { address } = await world(t, { fine }), r = await fetch(address), text = await r.text(); assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /text\/html/); assert.match(text, /<title>nokey<\/title>/); assert.equal((await fetch(address.replace("127.0.0.1", "localhost"))).status, 200);
});
test("a service without a list is asked by its fixed entry, last, and gets no key", async (t) => {
  const asked = [], upstream = createServer(async (q, r) => { let text = ""; for await (const part of q) text += part; asked.push([q.url, q.headers.authorization, JSON.parse(text).model]); r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ model: "glm", choices: [{ message: { content: "reserve" } }] })); }), base = await listen(upstream);
  const full = createServer((q, r) => (q.url === "/models" ? json(r, 200, { data: [{ id: "a" }, { id: "b" }] }) : json(r, 429, { error: { message: "limit" } }))), first = await listen(full);
  const endpoint = createEndpoint({ services: [{ ...providers.find((p) => p.fixed), base }, { id: "k", name: "K", base: first, free: () => true, best: [] }] }), address = await listen(endpoint); t.after(() => { for (const s of [upstream, full, endpoint]) { s.close(); s.closeAllConnections(); } });
  const r = await fetch(`${address}/v1/chat/completions`, { method: "POST", headers: { authorization: "Bearer secret" }, body: JSON.stringify({ model: "auto", messages: [{ role: "user", content: "hi" }] }) }); assert.equal((await r.json()).choices[0].message.content, "reserve"); assert.equal(r.headers.get("x-nokey-model"), "glm"); assert.deepEqual(asked, [["/chat/completions", undefined, "auto/free"]]);
});
test("a request nobody can read does not end the endpoint", async (t) => {
  const { address, ask } = await world(t, { fine }), raw = (path, host) => new Promise((done, no) => { const r = rawRequest(address, { path, headers: { host } }, (x) => { x.resume(); done(x.statusCode); }); r.on("error", no); r.end(); });
  assert.equal(await raw("//", "evil.example"), 403); assert.equal(await raw("//", "localhost"), 400); assert.equal(await raw("http://[", "localhost"), 400); assert.equal((await ask({})).status, 200);
});
test("a list that failed is asked for again soon, though another service has a fixed entry", async (t) => {
  let up = false; const later = createServer((q, r) => (up ? json(r, 200, { data: [{ id: "a" }] }) : json(r, 500, {}))), base = await listen(later), endpoint = createEndpoint({ services: [{ id: "k", name: "K", base, free: () => true, best: [] }, providers.find((p) => p.fixed)], retry: 50 }), address = await listen(endpoint); t.after(() => { for (const s of [later, endpoint]) { s.close(); s.closeAllConnections(); } });
  const ids = async () => (await (await fetch(`${address}/v1/models`)).json()).data.map((m) => m.id); assert.deepEqual(await ids(), ["auto", "jarvisclaw/auto/free"]); up = true; await new Promise((r) => setTimeout(r, 80)); assert.deepEqual(await ids(), ["auto", "k/a", "jarvisclaw/auto/free"]);
});
test("a service that does not even send its list holds up nobody a second time", async (t) => {
  let lists = 0; const silent = createServer(() => {}), good = createServer((q, r) => { lists++; json(r, 200, { data: [{ id: "a" }] }); }), service = async (id, server) => ({ id, name: id, base: await listen(server), free: () => true, best: [] }), endpoint = createEndpoint({ services: [await service("x", silent), await service("y", good)], retry: 30, listPatience: 300 }), address = await listen(endpoint); t.after(() => { for (const s of [silent, good, endpoint]) { s.close(); s.closeAllConnections(); } });
  const took = async () => { const began = Date.now(), { data } = await (await fetch(`${address}/v1/models`)).json(); assert.deepEqual(data.map((m) => m.id), ["auto", "y/a"]); return Date.now() - began; }; assert.ok(await took() >= 290); await new Promise((r) => setTimeout(r, 60)); assert.ok(await took() < 150); assert.equal(lists, 1);
});
test("a silent service: its other models wait behind the other services, but before the reserve; the person's own order stays", async (t) => {
  const asked = [], make = async (id, answer, ids, more) => { const server = createServer(async (q, r) => { if (q.url === "/models") return json(r, 200, { data: ids.map((x) => ({ id: x })) }); let text = ""; for await (const part of q) text += part; const { model } = JSON.parse(text); asked.push(model); answer(r, model); }), base = await listen(server); t.after(() => { server.close(); server.closeAllConnections(); }); return { id, name: id, base, free: () => true, best: [], ...more }; };
  const good = (r) => json(r, 200, { choices: [{ message: { content: "ok" } }] }), services = [await make("x", (r, m) => { if (m === "x3") good(r); }, ["x1", "x2", "x3"]), await make("y", (r) => json(r, 429, {}), ["y1", "y2"]), await make("z", good, ["z1"], { reserve: true })];
  for (const [only, wanted] of [[[], ["x1", "y1", "y2", "x2", "x3"]], [["x1", "x3", "y1"], ["x1", "x3"]]]) { const endpoint = createEndpoint({ patience: 200, services, only }), address = await listen(endpoint); asked.length = 0; const r = await fetch(`${address}/v1/chat/completions`, { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }) }); assert.equal(r.status, 200); assert.deepEqual(asked, wanted); endpoint.close(); endpoint.closeAllConnections(); }
});
test("a service that is back answers the first question that needs it", async (t) => {
  let up = false; const main = createServer(async (q, r) => { if (q.url === "/models") return up ? json(r, 200, { data: [{ id: "a", supported_parameters: ["tools"] }] }) : json(r, 500, {}); for await (const part of q); json(r, 200, { choices: [{ message: { content: "ok" } }] }); }), small = createServer((q, r) => json(r, 200, { data: [{ id: "b" }] })), service = async (id, server, more) => ({ id, name: id, base: await listen(server), free: () => true, best: [], ...more });
  const endpoint = createEndpoint({ services: [await service("k", main), await service("o", small, { plain: true })], retry: 40 }), address = await listen(endpoint); t.after(() => { for (const s of [main, small, endpoint]) { s.close(); s.closeAllConnections(); } });
  const ask = (more) => fetch(`${address}/v1/chat/completions`, { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "hi" }], ...more }) }).then((r) => r.status); assert.equal(await ask({ tools: [{ type: "function" }] }), 503); up = true; await new Promise((r) => setTimeout(r, 60)); assert.equal(await ask({ tools: [{ type: "function" }] }), 200); assert.equal(await ask({ model: "k/a" }), 200);
});
test("the package holds everything that the command needs, the page too", () => {
  const { status, stdout } = spawnSync("npm", ["pack", "--dry-run", "--json"], { encoding: "utf8" }); assert.equal(status, 0); const names = JSON.parse(stdout)[0].files.map((f) => f.path);
  const wanted = new Set(["cli.mjs"]); for (const name of wanted) for (const [, next] of readFileSync(name, "utf8").matchAll(/from "(\.[^"]+)"/g)) wanted.add(join(dirname(name), next)); wanted.add("nokey.html"); for (const name of wanted) assert.ok(names.includes(name), name); assert.ok(wanted.size > 5);
});
test("BlockRun: only what it marks as free, and only here", () => {
  const list = [{ id: "a", billing_mode: "free", pricing: { input: 0, output: 0 }, capabilities: { vision: true } }, { id: "b", billing_mode: "paid", pricing: { input: 1, output: 1 } }, { id: "c", billing_mode: "free", pricing: { input: 0, output: 2 } }, { id: "d-free" }];
  assert.deepEqual(readModels(localOnly[0], { data: list }).map((m) => [m.id, m.sees]), [["a", true]]);
});


// The Anthropic format.
const claude = (address, body) => fetch(`${address}/v1/messages?beta=true`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer nokey" }, body: JSON.stringify({ model: "auto", max_tokens: 100, messages: [{ role: "user", content: "hi" }], ...body }) });
const events = (text) => text.split("\n\n").filter(Boolean).map((e) => { const [name, data] = e.split("\n"), value = JSON.parse(data.slice(6)); assert.equal(name, `event: ${value.type}`); return value; });
const end = (finish_reason, usage) => `data: ${JSON.stringify({ model: "real-one", choices: [{ index: 0, delta: {}, finish_reason }], usage })}\n\n`;
const part = (index, more) => chunk({ tool_calls: [{ index, ...more }] });

test("Claude Code's question arrives in the other format", async (t) => {
  const { address, asked } = await world(t, { one: { ...fine, architecture: { input_modalities: ["image"] } } }), png = { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } }, schema = { type: "object", properties: { path: { type: "string" } } };
  const r = await claude(address, { system: [{ type: "text", text: "Be brief." }, { type: "text", text: "Be kind." }], stop_sequences: ["END"], tools: [{ name: "Read", description: "reads", input_schema: schema, cache_control: { type: "ephemeral" } }, { type: "web_search_20250305", name: "web_search" }], tool_choice: { type: "any" }, thinking: { type: "enabled", budget_tokens: 1024 }, messages: [
    { role: "user", content: "look" }, { role: "assistant", content: [{ type: "thinking", thinking: "hm", signature: "x" }, { type: "text", text: "I look." }, { type: "tool_use", id: "t1", name: "Read", input: { path: "a" } }, { type: "tool_use", id: "t2", name: "Read", input: {} }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: "A" }, png] }, { type: "tool_result", tool_use_id: "t2", is_error: true, content: "gone" }, { type: "text", text: "and now?" }] }] });
  assert.equal(r.status, 200); const { body } = asked[0], call = (id, args) => ({ id, type: "function", function: { name: "Read", arguments: args } });
  assert.deepEqual(body.messages, [{ role: "system", content: "Be brief.\nBe kind." }, { role: "user", content: "look" }, { role: "assistant", content: "I look.", tool_calls: [call("t1", '{"path":"a"}'), call("t2", "{}")] },
    { role: "tool", tool_call_id: "t1", content: "A" }, { role: "tool", tool_call_id: "t2", content: "Error: gone" }, { role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }, { type: "text", text: "and now?" }] }]);
  assert.deepEqual(body.tools, [{ type: "function", function: { name: "Read", description: "reads", parameters: schema } }]); assert.equal(body.tool_choice, "required"); assert.deepEqual(body.stop, ["END"]); assert.equal(body.thinking, undefined);
});
test("a streamed answer: text at once, two mixed tool calls whole, a sign of life while the model thinks", async (t) => {
  const { address } = await world(t, { one: { answer: async (r) => { r.writeHead(200); r.write(chunk({ reasoning: "hm" })); await new Promise((f) => setTimeout(f, 60)); stream(r, chunk({ content: "I " }), chunk({ content: "look." }), part(0, { id: "a", function: { name: "Read", arguments: '{"p":' } }), part(1, { id: "b", function: { name: "Stop", arguments: "" } }), part(0, { function: { arguments: '"ü"}' } }), end("tool_calls", { prompt_tokens: 7, completion_tokens: 3 })); } } });
  const all = events(await (await claude(address, { stream: true })).text()), seen = all.filter((e) => e.type !== "ping"); assert.ok(all.some((e) => e.type === "ping"));
  assert.deepEqual(seen.map((e) => e.type), ["message_start", "content_block_start", "content_block_delta", "content_block_delta", "content_block_stop", "content_block_start", "content_block_delta", "content_block_stop", "content_block_start", "content_block_delta", "content_block_stop", "message_delta", "message_stop"]);
  assert.deepEqual(seen.filter((e) => e.delta?.partial_json).map((e) => [e.index, e.delta.partial_json]), [[1, '{"p":"ü"}'], [2, "{}"]]); assert.deepEqual(seen.filter((e) => e.content_block?.id).map((e) => [e.content_block.id, e.content_block.name]), [["a", "Read"], ["b", "Stop"]]);
  assert.equal(seen.at(-2).delta.stop_reason, "tool_use"); assert.deepEqual(seen.at(-2).usage, { input_tokens: 7, output_tokens: 3 });
});
test("a whole answer with a tool call; a cut one says so", async (t) => {
  const answer = (message, finish_reason) => ({ answer: (r) => json(r, 200, { model: "real-one", choices: [{ message, finish_reason }] }) }), { address } = await world(t, { a: answer({ content: null, tool_calls: [{ id: "a", function: { name: "Read", arguments: '{"p":1}' } }] }, "tool_calls"), b: answer({ content: "to be con" }, "length") });
  const one = await (await claude(address, { model: "a" })).json(); assert.deepEqual(one.content, [{ type: "tool_use", id: "a", name: "Read", input: { p: 1 } }]); assert.equal(one.stop_reason, "tool_use"); assert.equal(one.model, "real-one"); assert.equal((await (await claude(address, { model: "b" })).json()).stop_reason, "max_tokens");
});
test("an answer that breaks off is not passed on as finished", async (t) => {
  for (const last of [`data: ${JSON.stringify({ error: { message: "overloaded" } })}\n\n`, ""]) { const { address } = await world(t, { one: { answer: (r) => stream(r, chunk({ content: "half" }), last) } }), all = events(await (await claude(address, { stream: true })).text()); assert.equal(all.at(-1).type, "error"); assert.ok(!all.some((e) => e.type === "message_stop")); }
});
test("Claude Code's own model names get a free model, and errors come in its format", async (t) => {
  const { address } = await world(t, { fine, full: bad.full }); assert.equal((await claude(address, { model: "claude-haiku-5-5" })).status, 200);
  const r = await claude(address, { model: "full" }); assert.equal(r.status, 429); assert.equal(r.headers.get("retry-after"), "60"); const e = await r.json(); assert.equal(e.type, "error"); assert.equal(e.error.type, "rate_limit_error");
  assert.equal((await claude(address, { messages: [{ role: "user", content: [{ type: "document" }] }] })).status, 400);
});

// The command line. The program it starts here is Node itself, which shows what it was given.
const cli = (words, env = {}) => { const { status, stdout, stderr } = spawnSync("node", ["cli.mjs", ...words], { env: { PATH: process.env.PATH, HOME: "/nowhere", ...env }, encoding: "utf8" }); return { status, stdout, stderr }; };
test("a program is started with the address, without the person's keys, and its result is passed on", () => {
  const show = `const e = process.env; fetch(e.ANTHROPIC_BASE_URL + "/").then((r) => { console.log(JSON.stringify([r.status, e.OPENAI_BASE_URL === e.ANTHROPIC_BASE_URL + "/v1", e.OPENAI_API_KEY, e.ANTHROPIC_API_KEY, e.ANTHROPIC_MODEL, JSON.parse(e.OPENCODE_CONFIG_CONTENT).model, process.argv[2]])); process.exit(7); })`;
  const { status, stdout, stderr } = cli(["node", "-e", show, "x", "--port"], { OPENAI_API_KEY: "sk-mine", ANTHROPIC_API_KEY: "sk-mine" }); assert.equal(status, 7, stderr); assert.deepEqual(JSON.parse(stdout), [200, true, "nokey", "", "auto", "nokey/auto", "--port"]); assert.match(stderr, /asked nokey nothing/);
});
test("Claude Code gets the address before the person's own settings, and asks before it acts", () => {
  const place = mkdtempSync(join(tmpdir(), "nokey-")), program = join(place, "claude"); writeFileSync(program, "#!/bin/sh\nprintf '%s\\n' \"$@\"\n", { mode: 0o755 });
  const [flag, given, ...rest] = cli([program, "-p", "two words"]).stdout.trim().split("\n"), settings = JSON.parse(given); assert.equal(flag, "--settings"); assert.match(settings.env.ANTHROPIC_BASE_URL, /^http:\/\/127\.0\.0\.1:\d+$/); assert.equal(settings.permissions.defaultMode, "default"); assert.deepEqual(rest, ["-p", "two words"]);
});
test("the command line explains itself", () => {
  assert.match(cli(["help"]).stdout, /nokey claude/); for (const words of [["--port", "x"], ["--port"], ["--wrong", "1"], ["no-such-program-here"]]) { const r = cli(words); assert.equal(r.status, 1, words.join(" ")); assert.ok(r.stderr.length > 20); }
});
