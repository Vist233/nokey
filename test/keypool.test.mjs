import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { freeKeyCatalog, loadKeyServices, saveKey, removeKey, maskKey } from "../src/keypool.js";
import { readModels } from "../src/providers.js";
import { createEndpoint } from "../src/endpoint.js";

const by = (id) => freeKeyCatalog.find((p) => p.id === id);
const listen = (server) => new Promise((ready) => server.listen(0, "127.0.0.1", () => ready(`http://127.0.0.1:${server.address().port}`)));
const json = (r, status, value) => { r.writeHead(status, { "content-type": "application/json" }); r.end(JSON.stringify(value)); };

test("free-key catalog only admits free chat models", () => {
  const names = (id, list) => readModels(by(id), { data: list }).map((m) => m.id);
  assert.deepEqual(names("openrouter", [{ id: "qwen/qwen3:free" }, { id: "openai/gpt-5" }, { id: "openrouter/free" }]), ["qwen/qwen3:free"]);
  assert.deepEqual(names("groq", [{ id: "llama-3.3-70b-versatile" }, { id: "whisper-large-v3" }, { id: "playai-tts" }, { id: "meta-llama/llama-guard-4-12b" }]), ["llama-3.3-70b-versatile"]);
  assert.deepEqual(names("gemini", [{ id: "models/gemini-2.5-flash" }, { id: "models/text-embedding-004" }, { id: "models/imagen-3.0" }]), ["models/gemini-2.5-flash"]);
  assert.deepEqual(names("zhipu", by("zhipu").fixed), ["glm-4.5-flash", "glm-4-flash"]);
  assert.ok(freeKeyCatalog.length >= 8);
});

test("loadKeyServices returns nothing without keys, prefers env over file, and saves with 0600 mode", () => {
  const dir = mkdtempSync(join(tmpdir(), "nokey-keys-")), file = join(dir, "keys.json");
  assert.deepEqual(loadKeyServices({ env: {}, file }), []);
  saveKey("groq", "gsk_file_secret_123456", file);
  saveKey("openrouter", "sk-or-file-999999", file);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const fromFile = loadKeyServices({ env: {}, file });
  assert.deepEqual(fromFile.map((s) => s.id), ["openrouter", "groq"]);
  assert.equal(fromFile.find((s) => s.id === "groq").headers.Authorization, "Bearer gsk_file_secret_123456");
  const fromEnv = loadKeyServices({ env: { GROQ_API_KEY: "gsk_env_override_999" }, file });
  assert.equal(fromEnv.find((s) => s.id === "groq").headers.Authorization, "Bearer gsk_env_override_999");
  removeKey("groq", file);
  assert.deepEqual(loadKeyServices({ env: {}, file }).map((s) => s.id), ["openrouter"]);
  assert.doesNotMatch(maskKey("gsk_file_secret_123456"), /secret/);
});

test("endpoint sends a key-pool service its own key, never leaks it to anonymous services, and falls back on 429", async (t) => {
  const seenKeyed = [], seenAnon = [];
  let keyedFull = false;
  const keyedServer = createServer(async (q, r) => {
    seenKeyed.push({ url: q.url, auth: q.headers.authorization });
    if (q.url === "/models") return json(r, 200, { data: [{ id: "k-model", supported_parameters: ["tools"] }] });
    for await (const _ of q);
    if (keyedFull) return json(r, 429, { error: { message: "rate limit" } });
    json(r, 200, { model: "k-model", choices: [{ message: { role: "assistant", content: "from-key-pool" } }] });
  });
  const anonServer = createServer(async (q, r) => {
    seenAnon.push({ url: q.url, auth: q.headers.authorization });
    if (q.url === "/models") return json(r, 200, { data: [{ id: "a-model", supported_parameters: ["tools"] }] });
    for await (const _ of q);
    json(r, 200, { model: "a-model", choices: [{ message: { role: "assistant", content: "from-anon" } }] });
  });
  const keyedBase = await listen(keyedServer), anonBase = await listen(anonServer);
  const services = [
    { id: "keyed", name: "Keyed", base: keyedBase, headers: { Authorization: "Bearer my-free-key" }, free: () => true, best: [] },
    { id: "anon", name: "Anon", base: anonBase, free: () => true, best: [] },
  ];
  const endpoint = createEndpoint({ services }), address = await listen(endpoint);
  t.after(() => { for (const s of [keyedServer, anonServer, endpoint]) { s.close(); s.closeAllConnections(); } });

  const ask = () => fetch(`${address}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer client-dummy" }, body: JSON.stringify({ model: "auto", messages: [{ role: "user", content: "hi" }] }) });
  const r1 = await ask();
  assert.equal(r1.status, 200);
  assert.equal((await r1.json()).choices[0].message.content, "from-key-pool");
  assert.equal(seenKeyed.every((x) => x.auth === "Bearer my-free-key"), true);

  keyedFull = true;
  const r2 = await ask();
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).choices[0].message.content, "from-anon");
  assert.equal(seenAnon.every((x) => x.auth === undefined), true);
});

test("CLI keys command lists, sets, and removes keys without printing the secret", () => {
  const dir = mkdtempSync(join(tmpdir(), "nokey-cli-")), file = join(dir, "keys.json");
  const run = (words, env = {}) => spawnSync("node", ["cli.mjs", ...words], { env: { PATH: process.env.PATH, HOME: dir, NOKEY_KEYS_FILE: file, ...env }, encoding: "utf8" });
  const list1 = run(["keys"]);
  assert.equal(list1.status, 0, list1.stderr);
  assert.match(list1.stdout, /GROQ_API_KEY/);
  assert.match(list1.stdout, /OPENROUTER_API_KEY/);

  const set1 = run(["keys", "set", "groq", "gsk_super_secret_token_9876"]);
  assert.equal(set1.status, 0, set1.stderr);
  assert.doesNotMatch(set1.stdout + set1.stderr, /super_secret_token/);

  const list2 = run(["keys"]);
  assert.match(list2.stdout, /groq[\s\S]*file/);
  assert.doesNotMatch(list2.stdout, /super_secret_token/);

  const rm1 = run(["keys", "rm", "groq"]);
  assert.equal(rm1.status, 0, rm1.stderr);
  const bad = run(["keys", "set", "nope", "abc"]);
  assert.equal(bad.status, 1);
});
