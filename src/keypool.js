// Optional local free-tier pool for services that require a free signup, login, or phone verification (no credit card).
// Never imported by the browser page (nokey.html); used only by the local endpoint and CLI when the user supplies keys.
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const NOT_CHAT = /whisper|tts|orpheus|audio|speech|transcribe|embed|rerank|guard|moderation|imagen|image|veo|video|flux|sdxl|stable-diffusion|bge-|mxbai|nomic|canary|parakeet|paligemma|lyria|nvclip|gliner|riva-translate|decision/i;
const SILICONFLOW_FREE = new Set([
  "Qwen/Qwen2.5-7B-Instruct",
  "Qwen/Qwen2.5-Coder-7B-Instruct",
  "Qwen/Qwen3-8B",
  "THUDM/glm-4-9b-chat",
  "THUDM/GLM-4-9B-0414",
  "deepseek-ai/DeepSeek-R1-Distill-Qwen-7B",
]);

export const freeKeyCatalog = [
  { id: "openrouter", name: "OpenRouter (free)", env: "OPENROUTER_API_KEY", base: "https://openrouter.ai/api/v1", page: "https://openrouter.ai/keys",
    signup: "email / GitHub, no card", note: "free :free models only (~50 req/day)",
    free: (id) => /:free$/.test(id) && !/^openrouter\//.test(id), best: [/deepseek/, /qwen/, /llama/, /gemma/, /mistral/] },
  { id: "groq", name: "Groq", env: "GROQ_API_KEY", base: "https://api.groq.com/openai/v1", page: "https://console.groq.com/keys",
    signup: "email / GitHub, no card", note: "fast open-weight models, daily free quota",
    free: (id) => !NOT_CHAT.test(id), best: [/llama-3\.3-70b/, /qwen/, /gpt-oss-120b/, /kimi/, /llama-4/, /llama/] },
  { id: "gemini", name: "Google AI Studio", env: "GEMINI_API_KEY", base: "https://generativelanguage.googleapis.com/v1beta/openai", page: "https://aistudio.google.com/apikey",
    signup: "Google account, no card", note: "Gemini Flash & Gemma permanent free tier",
    free: (id) => /(gemini-.*flash|gemma)/i.test(id) && !NOT_CHAT.test(id) && !/live|robotics|computer-use|deep-research/i.test(id),
    best: [/gemini-2\.5-flash(?!-lite)/, /gemini-2\.0-flash/, /gemini-.*flash/, /gemma/] },
  { id: "nvidia", name: "NVIDIA NIM", env: "NVIDIA_API_KEY", base: "https://integrate.api.nvidia.com/v1", page: "https://build.nvidia.com/",
    signup: "email / phone, no card", note: "free trial credits on flagship open models",
    free: (id) => !NOT_CHAT.test(id), best: [/deepseek/, /qwen/, /llama-3\.3-70b/, /nemotron/, /mistral/] },
  { id: "vaaya", name: "Vaaya", env: "VAAYA_API_KEY", base: "https://vaaya.ai/api/llm/v1", page: "https://vaaya.ai/",
    signup: "GitHub, no card", note: "200K tokens/day, 30 RPM on open models",
    free: (id) => !NOT_CHAT.test(id), best: [/qwen/, /deepseek/, /llama/, /mistral/] },
  { id: "clod", name: "CLoD", env: "CLOD_API_KEY", base: "https://api.clod.io/v1", page: "https://clod.io/",
    signup: "email, no card", note: "50 req & 200K tokens/day on open models",
    free: (id) => !NOT_CHAT.test(id), best: [/qwen/, /deepseek/, /llama/, /mistral/] },
  { id: "runcrate", name: "Runcrate", env: "RUNCRATE_API_KEY", base: "https://api.runcrate.ai/v1", page: "https://runcrate.ai/",
    signup: "GitHub only, no card", note: "5 open models free with GitHub sign-in",
    free: (id) => !NOT_CHAT.test(id), best: [/qwen/, /deepseek/, /llama/, /mistral/] },
  { id: "modelscope", name: "ModelScope", env: "MODELSCOPE_API_KEY", base: "https://api-inference.modelscope.cn/v1", page: "https://modelscope.cn/my/myaccesstoken",
    signup: "Alibaba Cloud + real-name, no card", note: "free API-Inference in China",
    free: (id) => !NOT_CHAT.test(id), best: [/Qwen/, /DeepSeek/, /GLM/, /Llama/] },
  { id: "siliconflow", name: "SiliconFlow (free)", env: "SILICONFLOW_API_KEY", base: "https://api.siliconflow.cn/v1", page: "https://cloud.siliconflow.cn/account/ak",
    signup: "phone + real-name, no card", note: "permanent free models only (no paid models)",
    free: (id) => SILICONFLOW_FREE.has(id), best: [/Qwen3-8B/, /DeepSeek/, /Qwen2\.5-Coder/, /Qwen2\.5-7B/, /GLM/] },
  { id: "zhipu", name: "Z AI (Zhipu)", env: "ZHIPU_API_KEY", base: "https://open.bigmodel.cn/api/paas/v4", page: "https://open.bigmodel.cn/usercenter/apikeys",
    signup: "phone, no card", note: "permanent free Flash models only",
    free: () => true, best: [/4\.5-flash/, /4-flash/],
    fixed: [{ id: "glm-4.5-flash", name: "GLM-4.5 Flash", context_length: 128_000, max_output: 8192 }, { id: "glm-4-flash", name: "GLM-4 Flash", context_length: 128_000, max_output: 4096 }] },
];

export const defaultKeysFile = (env = process.env) => env.NOKEY_KEYS_FILE || join(homedir(), ".nokey", "keys.json");

export function readKeysFile(file = defaultKeysFile()) {
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch { return {}; }
}

function writeKeysFile(keys, file = defaultKeysFile()) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, `${JSON.stringify(keys, null, 2)}\n`, { mode: 0o600 });
  try { chmodSync(file, 0o600); } catch { /* Windows or restricted fs */ }
}

export function saveKey(id, value, file = defaultKeysFile()) {
  if (!freeKeyCatalog.some((p) => p.id === id)) throw new Error(`Unknown provider "${id}". Run "nokey keys" to list supported providers.`);
  const key = String(value || "").trim();
  if (!key) throw new Error("API key cannot be empty.");
  const all = readKeysFile(file);
  all[id] = key;
  writeKeysFile(all, file);
}

export function removeKey(id, file = defaultKeysFile()) {
  if (!freeKeyCatalog.some((p) => p.id === id)) throw new Error(`Unknown provider "${id}". Run "nokey keys" to list supported providers.`);
  const all = readKeysFile(file);
  delete all[id];
  writeKeysFile(all, file);
}

export function maskKey(key) {
  const s = String(key || "");
  if (s.length <= 8) return "****";
  return `${s.slice(0, 4)}...${s.slice(-4)}`;
}

export function keyStatuses({ env = process.env, file = defaultKeysFile(env) } = {}) {
  const saved = readKeysFile(file);
  return freeKeyCatalog.map((p) => {
    const fromEnv = String(env[p.env] || "").trim();
    const fromFile = String(saved[p.id] || "").trim();
    const value = fromEnv || fromFile;
    return { ...p, configured: Boolean(value), source: fromEnv ? "env" : fromFile ? "file" : "", masked: value ? maskKey(value) : "" };
  });
}

export function loadKeyServices({ env = process.env, file = defaultKeysFile(env) } = {}) {
  const saved = readKeysFile(file), services = [];
  for (const p of freeKeyCatalog) {
    const key = String(env[p.env] || saved[p.id] || "").trim();
    if (!key) continue;
    services.push({ ...p, headers: { Authorization: `Bearer ${key}` }, keyPool: true });
  }
  return services;
}
