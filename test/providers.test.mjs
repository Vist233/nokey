import test from "node:test";
import assert from "node:assert/strict";
import { providers, readModels, autoOrder } from "../src/providers.js";
import { events } from "../src/api.js";

const by = (id) => providers.find((p) => p.id === id);

test("only free models are offered", () => {
  const names = (id, list) => readModels(by(id), { data: list }).map((m) => m.id);
  assert.deepEqual(names("kilo", [{ id: "a:free", isFree: true }, { id: "openai/gpt" }, { id: "x/toolcall:free", isFree: true }]), ["a:free"]);
  assert.deepEqual(names("openrouter", [{ id: "z-ai/glm-5.3:free" }, { id: "z-ai/glm-5.3" }]), ["z-ai/glm-5.3:free"]);
  assert.deepEqual(names("google", [{ id: "models/gemini-3.8-flash" }, { id: "models/gemini-3-pro" }, { id: "models/gemini-3-flash-image" }, { id: "models/gemma-4-31b-it" }]), ["models/gemini-3.8-flash", "models/gemma-4-31b-it"]);
  assert.deepEqual(names("siliconflow", [{ id: "Qwen/Qwen3-8B" }, { id: "Pro/Qwen/Qwen3-8B" }]), ["Qwen/Qwen3-8B"]);
});

test("Auto takes the best of each service before the second of any", () => {
  const models = [["groq", "openai/gpt-oss-20b"], ["groq", "openai/gpt-oss-120b"], ["kilo", "nvidia/nemotron-3-ultra:free"], ["kilo", "kilo-auto/free"]].map(([provider, id]) => ({ provider, id, sees: id.includes("ultra") }));
  assert.deepEqual(autoOrder([by("groq"), by("kilo")], models, false).map((m) => m.id), ["openai/gpt-oss-120b", "kilo-auto/free", "openai/gpt-oss-20b", "nvidia/nemotron-3-ultra:free"]);
  assert.deepEqual(autoOrder([by("groq"), by("kilo")], models, true).map((m) => m.id), ["nvidia/nemotron-3-ultra:free"]);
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
