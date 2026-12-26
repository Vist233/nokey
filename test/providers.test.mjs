import test from "node:test";
import assert from "node:assert/strict";
import { providers, localOnly, readModels, autoOrder, strongModels } from "../src/providers.js";
import { searchFiles } from "../src/tools.js";

const by = (id) => [...providers, ...localOnly].find((p) => p.id === id);

test("only free models are offered", () => {
  const names = (id, list) => readModels(by(id), { data: list }).map((m) => m.id);
  assert.deepEqual(names("kilo", [{ id: "a:free", isFree: true }, { id: "b:free" }, { id: "openai/gpt", isFree: false }, { id: "x/toolcall:free", isFree: true }, { id: "liquid/lfm-3-1.7b:free", isFree: true }, { id: "~r/flint-latest:free", isFree: true }, { id: "openrouter/free", isFree: true }, { id: "nvidia/nemotron-3-ultra-550b-a55b:free", isFree: true }]), ["a:free"]);
  assert.deepEqual(names("ovh", [{ id: "Qwen3.8-27B" }, { id: "Qwen3.5-397B-A17B" }]), ["Qwen3.8-27B"]);
  assert.deepEqual(names("pollinations", [{ id: "openai-fast" }, { id: "openai-large" }]), ["openai-fast"]);
  assert.deepEqual(names("llm7", by("llm7").fixed), ["default", "fast"]);
  assert.deepEqual(names("opencode", [{ id: "big-pickle" }, { id: "deepseek-v4.1-flash-free" }, { id: "claude-fable-5" }]), ["big-pickle", "deepseek-v4.1-flash-free"]);
});

test("a service that takes only short questions says so", () => { const [m] = readModels(by("ovh"), { data: [{ id: "Qwen3.8-27B", context_length: 262144 }] }); assert.ok(m.room < 400); assert.equal(m.tools, false); });

test("no service needs a key", () => { for (const p of providers) assert.ok(!Object.keys(p).some((k) => /key/i.test(k)), p.id); });

test("Auto takes the best of each service before the second of any", () => {
  const models = [["kilo", "nvidia/nemotron-3.5-super-vl:free"], ["ovh", "Qwen3.8-27B"], ["kilo", "kilo-auto/free"]].map(([provider, id]) => ({ provider, id, sees: !id.includes("auto") }));
  assert.deepEqual(autoOrder(providers, models, false).map((m) => m.id), ["nvidia/nemotron-3.5-super-vl:free", "Qwen3.8-27B", "kilo-auto/free"]);
  assert.deepEqual(autoOrder(providers, models, true).map((m) => m.id), ["nvidia/nemotron-3.5-super-vl:free", "Qwen3.8-27B"]);
});

test("words are found in files, the best place first, with the lines around it", () => {
  const files = [{ name: "a.txt", data: "one\nInvoice 4471 Lindgren\nthree\nfour\nfive\nsix\nInvoice 9" }, { name: "b.txt", data: "nothing" }], found = searchFiles(files, "invoice LINDGREN");
  assert.match(found, /^2 lines match/); assert.ok(found.indexOf("Lindgren") < found.indexOf("Invoice 9")); assert.match(found, /a\.txt, line 1:\none\nInvoice 4471/);
  assert.match(searchFiles(files, "zebra"), /None of the words is in a\.txt, b\.txt/);
});

test("the reserve comes after everything else", () => {
  const models = [["jarvisclaw", "auto/free"], ["kilo", "a"], ["kilo", "b"], ["kilo", "c"], ["ovh", "Qwen3.8-27B"]].map(([provider, id]) => ({ provider, id }));
  assert.deepEqual(autoOrder(providers, models, false).map((m) => m.id), ["a", "Qwen3.8-27B", "b", "c", "auto/free"]);
});
test("the row: strong models only, short names, none twice", () => {
  const ids = ["upstage/solar-mini-4-5-free", "nvidia/nemotron-3.5-lightning:free", "nvidia/nemotron-3.5-super-vl:free", "prime-intellect/intellect-4:free", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"].map((id) => ({ id, isFree: true }));
  assert.deepEqual(strongModels(providers, readModels(by("kilo"), ids)).map((m) => m.name), ["Intellect-4", "Nemotron 3.5 Super"]);
});

test("two models of a family do not get the same name", () => { assert.deepEqual(readModels(by("kilo"), [{ id: "nvidia/nemotron-3.5-super-vl:free", isFree: true }, { id: "nvidia/nemotron-3.5-super:free", isFree: true }]).map((m) => m.name), ["Nemotron 3.5 Super", "nemotron-3.5-super"]); });
