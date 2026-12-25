// The services nokey can talk to. Each one officially answers without an account or a key, costs nothing, and allows calls from a browser (checked 2026-12-24).
// A service that needs a key, or that can send a bill, does not belong here.
// `free` says which of the service's models cost nothing; `best` is the order in which Auto tries them (measured by experiments, ten questions each).
export const providers = [
  { id: "kilo", name: "Kilo Gateway", base: "https://api.kilo.ai/api/gateway", page: "https://kilo.ai/docs/gateway/authentication",
    limit: ["a number for each hour that Kilo does not name", "每小时有上限，Kilo 没有公布数字"], free: (id, model) => model?.isFree === true && !/toolcall/.test(id), best: [/kilo-auto\/free/, /solar-mini/, /nemotron-3\.5-super/, /particle/, /flint-v/, /omni/] },
  // `plain`: a question with tools would be longer than it takes. Its other models answer only one anonymous request a year.
  { id: "ovh", name: "OVHcloud AI Endpoints", base: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1", page: "https://docs.ovhcloud.com/en/guides/public-cloud/ai-machine-learning/ai-endpoints-capabilities",
    limit: ["2 requests a minute, 1,000 characters each", "每分钟 2 次，每次最多 1000 字符"], letters: 1000, plain: true, free: (id) => id === "Qwen3.8-27B", sees: () => true, best: [/Qwen/] },
];
// Refuses calls from browsers, so only nokey on the person's own computer (src/endpoint.js) can use it. "9 open-weight chat models are free and need no wallet" (blockrun.ai/docs).
// It may answer with another free model than the one asked for; the answer names the real one.
export const localOnly = [
  { id: "blockrun", name: "BlockRun", base: "https://blockrun.ai/api/v1", page: "https://blockrun.ai/docs", limit: ["no number given", "没有公布数字"], free: (id, model) => model?.billing_mode === "free" && !model.pricing?.input && !model.pricing?.output, sees: (id, model) => Boolean(model?.capabilities?.vision), best: [/minimax/, /step-/, /ultra/, /super/, /inkling/] },
];

// Used until the live list has arrived, or when it cannot be loaded.
export const firstModels = [
  ["kilo", "kilo-auto/free", "Auto Free", false], ["kilo", "upstage/solar-mini-4-5-free", "Solar Mini 4.5", false], ["kilo", "nvidia/nemotron-3.5-super-vl:free", "Nemotron 3.5 Super VL", true],
  ["kilo", "particle-ai/particle-1:free", "Particle-1", true], ["ovh", "Qwen3.8-27B", "Qwen3.8 27B", true],
].map(([provider, id, name, sees]) => ({ provider, id, name, sees }));

const plainName = (id) => id.replace(/^models\//, "").replace(/^~?[^/]+\//, "").replace(/:free$|-free$/, "");

export function readModels(provider, answer) {
  const list = Array.isArray(answer) ? answer : answer.data || answer.models || [];
  return list.map((m) => ({ ...m, id: m.id || m.name })).filter((m) => m.id && provider.free(m.id, m)).map((m) => ({
    provider: provider.id, id: m.id,
    name: (m.name && m.name !== m.id ? m.name.replace(/^[^:]+: /, "").replace(/ \(free\)$/, "") : plainName(m.id)),
    ...(Number(m.context_length) > 0 ? { context: Number(m.context_length) } : {}),
    sees: (m.architecture?.input_modalities || []).includes("image") || Boolean(provider.sees?.(m.id, m)),
    tools: !provider.plain && (m.supported_parameters?.includes("tools") ?? true), room: provider.letters ? provider.letters / 3 : m.context_length || 32_000, output: m.top_provider?.max_completion_tokens || m.max_output || 8192,
  }));
}

const MOST_TRIES = 6; // for each service
// The order in which Auto tries models: the best model of each service first, then the second of each, and so on.
export function autoOrder(services, models, needsSight) {
  const ranked = services.map((s) => {
    const mine = models.filter((m) => m.provider === s.id && (!needsSight || m.sees));
    const place = (m) => { const i = (s.best || []).findIndex((r) => r.test(m.id)); return i < 0 ? 99 : i; };
    return mine.sort((a, b) => place(a) - place(b));
  });
  const order = [];
  for (let i = 0; i < MOST_TRIES; i++) for (const list of ranked) if (list[i]) order.push(list[i]);
  return order;
}
