// One answer: a free model works with tools until it can answer. The loop is the kernel of Sakura, https://github.com/Vist233/Sakura, MIT.
import { createKernel } from "sakura:kernel/src/index.js";
import { createChatClient } from "sakura:llm/src/index.js";
import { createMemoryLog } from "sakura:session/src/memory-log.js";
import { failure, ServiceError } from "./api.js";

const MOST_ROUNDS = 8; // then the model has to answer with what it has
const CONTEXT = 64_000; // tokens, for a model whose size the service does not name
// Older browsers cannot loop over a stream.
if (!ReadableStream.prototype[Symbol.asyncIterator]) ReadableStream.prototype[Symbol.asyncIterator] = async function* () { const reader = this.getReader(); try { while (true) { const { done, value } = await reader.read(); if (done) return; yield value; } } finally { reader.cancel().catch(() => {}); } };

const nothing = async () => { throw new Error("There are no files and no commands here."); };
const env = { cwd: "/", resolve: (p) => p, readFile: nothing, writeFile: nothing, stat: async () => undefined, list: async () => [], exec: nothing, spawn: () => { throw new Error("There are no commands here."); }, dispose: async () => {} };

// Sends no key, and says in the service's own words what went wrong.
async function plainFetch(url, init) {
  const headers = new Headers(init.headers); headers.delete("authorization");
  const response = await fetch(url, { ...init, headers });
  if (!response.ok) throw await failure(response);
  return response;
}

const parts = (content) => (typeof content === "string" ? [{ type: "text", text: content }] : content.map((c) => (c.type === "text" ? c : { type: "image", mediaType: c.image_url.url.slice(5, c.image_url.url.indexOf(";")), ref: c.image_url.url })));

// The conversation until now. It outlives a change of the model, so what was looked up is not looked up again.
export async function conversation(messages) {
  const log = createMemoryLog();
  for (const m of messages) await log.append({ type: "message", message: { role: m.role, content: parts(m.content), ts: Date.now(), ...(m.role === "assistant" ? { stop: "stop" } : {}) } });
  return log;
}

// `on` hears: text(piece), thought(piece), again() when the words so far do not count, before() when they were said before using a tool, begin(call), end(call, text, failed).
export async function work({ log, service, model, system, tools, signal, patience, on }) {
  const client = createChatClient({ baseUrl: service.base, apiKey: "", model: model.id, contextWindow: model.context || CONTEXT, fetch: plainFetch, retry: { maxRetries: 0 }, idleTimeoutMs: patience, headerTimeoutMs: patience, resolveImage: async (ref) => ref, compat: { streamUsage: false } });
  let trouble = null, rounds = 0, said = "", reason = "stop", asked = null;
  const llm = { model: client.model, async *stream(request, stop) { asked = log.leaf(); try { yield* client.stream(request, stop); } catch (error) { trouble = error; throw error; } } };
  // The kernel keeps tools that the conversation once had, so they are left out here.
  const limit = { name: "limit", setup(api) { api.on("request", (request) => (rounds >= MOST_ROUNDS || !tools.length ? { ...request, tools: [] } : request)); } };
  const run = createKernel({ llm, env, system, tools, plugins: [limit] }).run(log), cancel = () => run.cancel();
  signal.addEventListener("abort", cancel, { once: true }); if (signal.aborted) cancel();
  try {
    for await (const e of run.events) {
      if (e.type === "message_update" && e.delta.type === "text") { said += e.delta.text; on.text(e.delta.text); }
      else if (e.type === "reasoning_update") on.thought(e.delta);
      else if (e.type === "message_reset") { said = ""; on.again(); }
      else if (e.type === "message_end" && e.message.role === "assistant") { reason = e.message.stop; if (e.message.content.some((c) => c.type === "tool_call")) { rounds++; said = ""; on.before(); } }
      else if (e.type === "tool_start") on.begin(e.call);
      else if (e.type === "tool_end") on.end(e.call, e.result.content.map((c) => c.text ?? "").join("\n"), Boolean(e.result.isError));
    }
    const result = await run.result;
    if (signal.aborted) return "stop";
    if (result.reason !== "done") throw explain(trouble, result.error, patience);
    if (!said.trim()) log.rewindTo(asked); // an empty answer must not look like the end to the next model
    if (!said.trim()) throw new ServiceError("empty answer", 502, 0);
    return reason;
  } finally { signal.removeEventListener("abort", cancel); }
}
function explain(error, text, patience) {
  if (error?.cause instanceof ServiceError) return error.cause;
  if (error?.name === "StalledStreamError") return new ServiceError(`no answer for ${patience / 1000} seconds`, 504, 0);
  return new ServiceError(error?.message || text || "the service stopped", error?.status || 0, error?.retryAfterMs || 0);
}
