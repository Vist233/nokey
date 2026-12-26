// The services nokey can talk to. Each one officially answers without an account or a key, costs nothing, and allows calls from a browser (checked 2026-12-26).
// A service that needs a key, or that can send a bill, does not belong here.
// `free` says which of the service's models cost nothing; `best` is the order in which Auto tries them.
// `strong`: the models that get a place in the row, with a short name: large ones (100 billion parameters and more, or as good in our questions) that really answered. Nemotron 3 Ultra is on the list of Kilo, but answered 404 each of the ten times we asked. The others only help Auto when these are full.
export const providers = [
  { id: "kilo", name: "Kilo Gateway", base: "https://api.kilo.ai/api/gateway", page: "https://kilo.ai/docs/gateway/authentication",
    limit: ["limited by the hour, no number published", "按小时限量，未公布数字"], free: (id, model) => model?.isFree === true && !/toolcall|lfm|-latest\b|^openrouter\/|nemotron-3-ultra-550b/.test(id), best: [/beam/, /intellect/, /nemotron-3\.5-super/, /particle/, /kilo-auto\/free/, /solar-mini/, /flint-v/, /omni/],
    strong: [[/beam/, "Beam 1.0"], [/intellect-4/, "Intellect-4"], [/nemotron-3\.5-super/, "Nemotron 3.5 Super"], [/particle-1/, "Particle-1"]] },
  // `plain`: a question with tools would be longer than it takes. Its other models answer only one anonymous request a year.
  { id: "ovh", name: "OVHcloud AI Endpoints", base: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1", page: "https://docs.ovhcloud.com/en/guides/public-cloud/ai-machine-learning/ai-endpoints-capabilities",
    limit: ["2 requests a minute, 1,000 characters each", "每分钟 2 次，每次最多 1000 字符"], letters: 1000, plain: true, free: (id) => id === "Qwen3.8-27B", sees: () => true, best: [/Qwen/], strong: [[/Qwen3\.8-27B/, "Qwen3.8 27B"]] },
  // Legacy text endpoint still answers anonymously with CORS=* (1 reply every 45 s per network).
  { id: "pollinations", name: "Pollinations", base: "https://text.pollinations.ai/openai", page: "https://pollinations.ai",
    limit: ["1 reply every 45 seconds per network", "每网络每 45 秒 1 次"], free: (id) => id === "openai-fast", best: [/openai-fast/] },
  // One entry that picks an open model itself. It publishes no list, and asks that no key is sent at all. `reserve`: asked only when the services above are full.
  { id: "jarvisclaw", name: "JarvisClaw", base: "https://api.jarvisclaw.ai/v1", page: "https://jarvisclaw.ai/en/free-llm-api", limit: ["limited by the minute, no number published", "按分钟限量，未公布数字"], reserve: true, best: [], free: () => true,
    fixed: [{ id: "auto/free", name: "Free pool", context_length: 32_000, max_output: 4096 }] },
  // Small daily anonymous allowance on `default` and `fast` aliases when no Authorization header is sent; kept in reserve.
  { id: "llm7", name: "LLM7.io", base: "https://api.llm7.io/v1", page: "https://llm7.io", limit: ["small daily anonymous token allowance", "每日少量匿名 token 配额"], reserve: true, best: [/^default$/, /^fast$/], free: () => true,
    fixed: [{ id: "default", name: "Default (free)", context_length: 32_000, max_output: 4096 }, { id: "fast", name: "Fast (free)", context_length: 32_000, max_output: 4096 }] },
];
// Refuses calls from browsers, so only nokey on the person's own computer (src/endpoint.js) can use them.
export const localOnly = [
  // "9 open-weight chat models are free and need no wallet" (blockrun.ai/docs). May answer with another free model than requested.
  { id: "blockrun", name: "BlockRun", base: "https://blockrun.ai/api/v1", page: "https://blockrun.ai/docs", limit: ["no number given", "没有公布数字"], free: (id, model) => model?.billing_mode === "free" && !model.pricing?.input && !model.pricing?.output, sees: (id, model) => Boolean(model?.capabilities?.vision), best: [/minimax/, /step-/, /ultra/, /super/, /inkling/] },
  // Free rotating pool on OpenCode Zen; no CORS headers, rate-limited per IP.
  { id: "opencode", name: "OpenCode Zen", base: "https://opencode.ai/zen/v1", page: "https://opencode.ai/docs/zen/", limit: ["free pool limited by IP", "免费池按 IP 限量"], free: (id) => /-free$|^big-pickle$/.test(id), best: [/nemotron-3\.5-super/, /deepseek/, /mimo/, /big-pickle/, /nemotron-3\.5-lightning/] },
];

// Used until the live list has arrived, or when it cannot be loaded.
export const firstModels = [
  ["kilo", "kilo-auto/free", "Auto Free", false], ["kilo", "reflection/beam-contributor", "Beam 1.0", false], ["kilo", "nvidia/nemotron-3.5-super-vl:free", "Nemotron 3.5 Super", true],
  ["kilo", "particle-ai/particle-1:free", "Particle-1", true], ["ovh", "Qwen3.8-27B", "Qwen3.8 27B", true], ["jarvisclaw", "auto/free", "Free pool", false],
].map(([provider, id, name, sees]) => ({ provider, id, name, sees }));

const plainName = (id) => id.replace(/^models\//, "").replace(/^~?[^/]+\//, "").replace(/:free$|-free$/, "");

// One name for a model, in the row and above its answer.
export const shortName = (service, id) => service.strong?.find(([test]) => test.test(id))?.[1];

export function readModels(provider, answer) {
  const list = Array.isArray(answer) ? answer : answer.data || answer.models || [], taken = new Set();
  const short = (id) => { const name = shortName(provider, id); if (taken.has(name)) return; taken.add(name); return name; };
  return list.map((m) => ({ ...m, id: m.id || m.name })).filter((m) => m.id && provider.free(m.id, m)).map((m) => ({
    provider: provider.id, id: m.id,
    name: short(m.id) || (m.name && m.name !== m.id ? m.name.replace(/^[^:]+: /, "").replace(/ \(free\)$/, "") : plainName(m.id)),
    ...(Number(m.context_length) > 0 ? { context: Number(m.context_length) } : {}),
    sees: (m.architecture?.input_modalities || []).includes("image") || Boolean(provider.sees?.(m.id, m)),
    tools: !provider.plain && (m.supported_parameters?.includes("tools") ?? true), room: provider.letters ? provider.letters / 3 : m.context_length || 32_000, output: m.top_provider?.max_completion_tokens || m.max_output || 8192,
  }));
}

const MOST_TRIES = 6; // for each service
// The order in which Auto tries models: the best model of each service first, then the second of each, and so on. `letters`: how long the question is; `tools`: whether it needs them.
export function autoOrder(services, models, needsSight, { letters = 0, tools = false } = {}) {
  const ranked = services.map((s) => {
    const mine = models.filter((m) => m.provider === s.id && (!needsSight || m.sees));
    const place = (m) => { const i = (s.best || []).findIndex((r) => r.test(m.id)); return i < 0 ? 99 : i; };
    return mine.sort((a, b) => place(a) - place(b));
  });
  const order = [];
  // A service that takes no tools helps only when those that do are full.
  const turn = (s) => (s.reserve ? 2 : tools && s.plain ? 1 : 0);
  for (const now of [0, 1, 2]) for (let i = 0; i < MOST_TRIES; i++) ranked.forEach((list, s) => { if (list[i] && turn(services[s]) === now && !(services[s].letters < letters)) order.push(list[i]); });
  return order;
}
// After a model was silent, the others of its service wait behind those of the other services, but the reserve stays last. Changes the list.
export function othersFirst(order, silent, services) {
  const rest = order.splice(order.indexOf(silent) + 1), turn = (m) => (services.find((s) => s.id === m.provider)?.reserve ? 2 : m.provider === silent.provider ? 1 : 0);
  order.push(...[0, 1, 2].flatMap((now) => rest.filter((m) => turn(m) === now)));
}
// The models for the row.
export function strongModels(services, models) {
  return services.flatMap((s) => (s.strong || []).flatMap(([test]) => models.find((x) => x.provider === s.id && test.test(x.id)) ?? []));
}
