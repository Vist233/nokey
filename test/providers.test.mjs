import test from "node:test";
import assert from "node:assert/strict";
import { providers, readModels, autoOrder } from "../src/providers.js";
import { events } from "../src/api.js";

const by = (id) => providers.find((p) => p.id === id);

test("only free models are offered", () => {
  const names = (id, list) => readModels(by(id), { data: list }).map((m) => m.id);
  assert.deepEqual(names("kilo", [{ id: "a:free", isFree: true }, { id: "b:free" }, { id: "openai/gpt", isFree: false }, { id: "x/toolcall:free", isFree: true }]), ["a:free"]);
  assert.deepEqual(names("ovh", [{ id: "Qwen3.8-27B" }, { id: "Qwen3.5-397B-A17B" }]), ["Qwen3.8-27B"]);
});

test("no service needs a key", () => { for (const p of providers) assert.ok(!Object.keys(p).some((k) => /key/i.test(k)), p.id); });

test("Auto takes the best of each service before the second of any", () => {
  const models = [["kilo", "nvidia/nemotron-3.5-super-vl:free"], ["ovh", "Qwen3.8-27B"], ["kilo", "kilo-auto/free"]].map(([provider, id]) => ({ provider, id, sees: !id.includes("auto") }));
  assert.deepEqual(autoOrder(providers, models, false).map((m) => m.id), ["kilo-auto/free", "Qwen3.8-27B", "nvidia/nemotron-3.5-super-vl:free"]);
  assert.deepEqual(autoOrder(providers, models, true).map((m) => m.id), ["nvidia/nemotron-3.5-super-vl:free", "Qwen3.8-27B"]);
});

test("events survive any split of the bytes", async () => {
  const bytes = new TextEncoder().encode(': hello\n\ndata: {"a":"你好"}\r\n\r\ndata: [DONE]');
  for (const size of [1, 2, 3, 7, 100]) {
    const stream = new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close(); } });
    const got = [];
    for await (const e of events(stream)) got.push(e);
    assert.deepEqual(got, ['{"a":"你好"}', "[DONE]"]);
  }
});
