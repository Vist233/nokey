// The services nokey can talk to. Each one is an official free offer that allows calls straight from a browser (checked 2026-12-23).
// `free` says which of the service's models cost nothing; `best` is the order in which Auto tries them.
export const providers = [
  { id: "google", name: "Google AI Studio", base: "https://generativelanguage.googleapis.com/v1beta/openai", keyPage: "https://aistudio.google.com/apikey",
    limit: ["Limits per model, shown in AI Studio", "每个模型有各自限额，在 AI Studio 查看"], free: (id) => /^(models\/)?(gemini-.*flash|gemma-)/.test(id) && !/image|tts|live|audio|embedding/.test(id), sees: (id) => /gemini|gemma-4/.test(id),
    best: [/gemini-3\.8-flash$/, /gemini-3\.6-flash$/, /gemini-.*flash$/, /gemma/] },
  { id: "groq", name: "Groq", base: "https://api.groq.com/openai/v1", keyPage: "https://console.groq.com/keys",
    limit: ["30 requests a minute, 1,000 a day; very fast", "每分钟 30 次，每天 1000 次；速度很快"], free: (id) => !/whisper|guard|tts|orpheus/.test(id), best: [/gpt-oss-120b/, /qwen/, /gpt-oss/] },
  { id: "openrouter", name: "OpenRouter", base: "https://openrouter.ai/api/v1", keyPage: "https://openrouter.ai/settings/keys",
    limit: ["20 requests a minute, 50 a day", "每分钟 20 次，每天 50 次"], free: (id) => /:free$/.test(id) && !/toolcall/.test(id), best: [/glm-5/, /nemotron-3-ultra/, /intellect/, /:free$/] },
  { id: "modelscope", name: "ModelScope 魔搭", base: "https://api-inference.modelscope.cn/v1", keyPage: "https://modelscope.cn/my/myaccesstoken",
    limit: ["2,000 requests a day; needs a phone number", "每天 2000 次；需要手机号"], free: () => true, sees: (id) => /VL|Qwen3\.[5-9]/.test(id), best: [/DeepSeek-V4\.1/, /DeepSeek-V4-Pro/, /GLM-5/, /Qwen3\.8/] },
  { id: "siliconflow", name: "SiliconFlow 硅基流动", base: "https://api.siliconflow.cn/v1", keyPage: "https://cloud.siliconflow.cn/account/ak",
    limit: ["The small models are free; needs a phone number", "小模型永久免费；需要手机号"], free: (id) => /^(THUDM\/GLM-Z1-9B-0414|THUDM\/GLM-4-9B-0414|Qwen\/Qwen2\.5-7B-Instruct|Qwen\/Qwen3-8B|Qwen\/Qwen3\.5-4B|XingChenAGI\/Xing4\.0-29B|deepseek-ai\/DeepSeek-R1-0528-Qwen3-8B)$/.test(id),
    best: [/Xing4/, /Qwen3-8B$/, /GLM-Z1/] },
  { id: "cohere", name: "Cohere", base: "https://api.cohere.ai/compatibility/v1", keyPage: "https://dashboard.cohere.com/api-keys",
    limit: ["20 requests a minute, 1,000 a month", "每分钟 20 次，每月 1000 次"], free: (id) => /^command-/.test(id), sees: (id) => /vision/.test(id), best: [/command-a-plus/, /command-a-0/] },
  { id: "kilo", name: "Kilo Gateway", base: "https://api.kilo.ai/api/gateway", keyless: true, keyPage: "https://kilo.ai",
    limit: ["200 requests an hour, no account", "每小时 200 次，无需账号"], free: (id, model) => model?.isFree === true && !/toolcall/.test(id), best: [/nemotron-3\.5-super/, /kilo-auto\/free/, /particle/, /flint/, /nemotron-3-ultra/] },
];

// Used until the live list has arrived, or when it cannot be loaded.
export const firstModels = [
  ["nvidia/nemotron-3.5-super-vl:free", "Nemotron 3.5 Super VL", true], ["kilo-auto/free", "Auto Free", false], ["particle-ai/particle-1:free", "Particle-1", true], ["recursive/flint-v1.1:free", "Flint 1.1", false],
].map(([id, name, sees]) => ({ provider: "kilo", id, name, sees }));

const plainName = (id) => id.replace(/^models\//, "").replace(/^~?[^/]+\//, "").replace(/:free$|-free$/, "");

export function readModels(provider, answer) {
  const list = Array.isArray(answer) ? answer : answer.data || answer.models || [];
  return list.map((m) => ({ ...m, id: m.id || m.name })).filter((m) => m.id && provider.free(m.id, m)).map((m) => ({
    provider: provider.id, id: m.id,
    name: (m.name && m.name !== m.id ? m.name.replace(/^[^:]+: /, "").replace(/ \(free\)$/, "") : plainName(m.id)),
    sees: (m.architecture?.input_modalities || []).includes("image") || Boolean(provider.sees?.(m.id)),
  }));
}

// The order in which Auto tries models: own keys first, the best model of each service first, then the second of each, and so on.
export function autoOrder(services, models, needsSight) {
  const ranked = services.map((s) => {
    const mine = models.filter((m) => m.provider === s.id && (!needsSight || m.sees));
    const place = (m) => { const i = (s.best || []).findIndex((r) => r.test(m.id)); return i < 0 ? 99 : i; };
    return mine.sort((a, b) => place(a) - place(b));
  });
  const order = [];
  for (let i = 0; i < 4; i++) for (const list of ranked) if (list[i]) order.push(list[i]);
  return order;
}
