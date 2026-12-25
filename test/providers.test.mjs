import test from "node:test";
import assert from "node:assert/strict";
import { providers, readModels, autoOrder } from "../src/providers.js";
import { searchFiles } from "../src/tools.js";

const by = (id) => providers.find((p) => p.id === id);

test("only free models are offered", () => {
  const names = (id, list) => readModels(by(id), { data: list }).map((m) => m.id);
  assert.deepEqual(names("kilo", [{ id: "a:free", isFree: true }, { id: "b:free" }, { id: "openai/gpt", isFree: false }, { id: "x/toolcall:free", isFree: true }]), ["a:free"]);
  assert.deepEqual(names("ovh", [{ id: "Qwen3.8-27B" }, { id: "Qwen3.5-397B-A17B" }]), ["Qwen3.8-27B"]);
});

test("a service that takes only short questions says so", () => { const [m] = readModels(by("ovh"), { data: [{ id: "Qwen3.8-27B", context_length: 262144 }] }); assert.ok(m.room < 400); assert.equal(m.tools, false); });

test("no service needs a key", () => { for (const p of providers) assert.ok(!Object.keys(p).some((k) => /key/i.test(k)), p.id); });

test("Auto takes the best of each service before the second of any", () => {
  const models = [["kilo", "nvidia/nemotron-3.5-super-vl:free"], ["ovh", "Qwen3.8-27B"], ["kilo", "kilo-auto/free"]].map(([provider, id]) => ({ provider, id, sees: !id.includes("auto") }));
  assert.deepEqual(autoOrder(providers, models, false).map((m) => m.id), ["kilo-auto/free", "Qwen3.8-27B", "nvidia/nemotron-3.5-super-vl:free"]);
  assert.deepEqual(autoOrder(providers, models, true).map((m) => m.id), ["nvidia/nemotron-3.5-super-vl:free", "Qwen3.8-27B"]);
});

test("words are found in files, the best place first, with the lines around it", () => {
  const files = [{ name: "a.txt", data: "one\nInvoice 4471 Lindgren\nthree\nfour\nfive\nsix\nInvoice 9" }, { name: "b.txt", data: "nothing" }], found = searchFiles(files, "invoice LINDGREN");
  assert.match(found, /^2 lines match/); assert.ok(found.indexOf("Lindgren") < found.indexOf("Invoice 9")); assert.match(found, /a\.txt, line 1:\none\nInvoice 4471/);
  assert.match(searchFiles(files, "zebra"), /None of the words is in a\.txt, b\.txt/);
});
