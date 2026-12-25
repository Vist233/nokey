// The Anthropic format (what Claude Code speaks) to the OpenAI format and back.
import { ServiceError } from "./api.js";

const textOf = (content) => (typeof content === "string" ? content : (content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n"));
const picture = ({ source: s }) => ({ type: "image_url", image_url: { url: s.type === "url" ? s.url : `data:${s.media_type};base64,${s.data}` } });
const choices = { auto: "auto", any: "required", none: "none" };

function fromPerson(content) {
  const out = [], parts = [];
  for (const b of typeof content === "string" ? [{ type: "text", text: content }] : content || []) {
    if (b.type === "text") parts.push({ type: "text", text: b.text });
    else if (b.type === "image") parts.push(picture(b));
    else if (b.type === "tool_result") {
      out.push({ role: "tool", tool_call_id: b.tool_use_id, content: `${b.is_error ? "Error: " : ""}${textOf(b.content)}` });
      if (Array.isArray(b.content)) parts.push(...b.content.filter((x) => x.type === "image").map(picture));
    } else throw new ServiceError(`The free models take texts and pictures, not "${b.type}".`, 400, 0);
  }
  if (parts.length) out.push({ role: "user", content: parts.every((p) => p.type === "text") ? parts.map((p) => p.text).join("\n") : parts });
  return out;
}
function fromModel(content) {
  if (typeof content === "string") return { role: "assistant", content };
  const calls = content.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
  return { role: "assistant", content: textOf(content), ...(calls.length ? { tool_calls: calls } : {}) };
}

export function toChat(body) {
  const system = textOf(body.system), choice = body.tool_choice;
  // Tools that only Anthropic's own servers can run have no input_schema.
  const tools = (body.tools || []).filter((t) => t.input_schema).map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
  return {
    model: body.model, stream: Boolean(body.stream), max_tokens: body.max_tokens,
    ...(body.stream ? { stream_options: { include_usage: true } } : {}), ...(body.temperature === undefined ? {} : { temperature: body.temperature }), ...(body.stop_sequences?.length ? { stop: body.stop_sequences } : {}),
    messages: [...(system ? [{ role: "system", content: system }] : []), ...body.messages.flatMap((m) => (m.role === "assistant" ? [fromModel(m.content)] : fromPerson(m.content)))],
    ...(tools.length ? { tools, ...(choice ? { tool_choice: choice.type === "tool" ? { type: "function", function: { name: choice.name } } : choices[choice.type] } : {}) } : {}),
  };
}

const reason = (finish, calls) => (calls ? "tool_use" : finish === "length" ? "max_tokens" : "end_turn");
const usage = (u) => ({ input_tokens: u?.prompt_tokens || 0, output_tokens: u?.completion_tokens || 0 });
const id = (kind) => `${kind}_${crypto.randomUUID().replaceAll("-", "")}`;

export function toMessage(answer, model) {
  const { message, finish_reason: finish } = answer.choices[0], calls = message.tool_calls || [], content = message.content ? [{ type: "text", text: message.content }] : [];
  for (const c of calls) {
    let input; try { input = JSON.parse(c.function.arguments || "{}"); } catch { throw new ServiceError("The model called a tool with broken input.", 502, 0); }
    content.push({ type: "tool_use", id: c.id || id("toolu"), name: c.function.name, input });
  }
  return { id: id("msg"), type: "message", role: "assistant", model, content, stop_reason: reason(finish, calls.length), stop_sequence: null, usage: usage(answer.usage) };
}

const event = (type, more) => `event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`;
// Text goes on at once. Calls of tools are kept until they are complete, because services may send several of them mixed.
export async function* toEvents(pieces, model) {
  const decoder = new TextDecoder(), calls = []; let rest = "", block = -1, writing = false, finish, used, silent;
  yield event("message_start", { message: { id: id("msg"), type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: usage() } });
  for await (const piece of pieces) {
    rest += decoder.decode(piece, { stream: true }); const lines = rest.split(/\r?\n/); rest = lines.pop(); silent = true;
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      let part; try { part = JSON.parse(line.slice(5)); } catch { continue; }
      if (part.error) return yield event("error", toError(502, part.error.message || "The service stopped."));
      used = part.usage || used; const one = part.choices?.[0]; finish = one?.finish_reason || finish;
      if (one?.delta?.content) {
        if (!writing) { writing = true; yield event("content_block_start", { index: ++block, content_block: { type: "text", text: "" } }); }
        yield event("content_block_delta", { index: block, delta: { type: "text_delta", text: one.delta.content } }); silent = false;
      }
      for (const c of one?.delta?.tool_calls || []) { const call = (calls[c.index ?? 0] ||= { name: "", input: "" }); call.id ||= c.id; call.name ||= c.function?.name; call.input += c.function?.arguments || ""; }
    }
    if (silent) yield event("ping", {}); // the tool would take a long silence for a broken line
  }
  if (!finish) return yield event("error", toError(502, "The service broke off in the middle of the answer."));
  if (writing) yield event("content_block_stop", { index: block });
  for (const call of calls.filter(Boolean)) {
    yield event("content_block_start", { index: ++block, content_block: { type: "tool_use", id: call.id || id("toolu"), name: call.name, input: {} } });
    yield event("content_block_delta", { index: block, delta: { type: "input_json_delta", partial_json: call.input || "{}" } });
    yield event("content_block_stop", { index: block });
  }
  yield event("message_delta", { delta: { stop_reason: reason(finish, calls.length), stop_sequence: null }, usage: usage(used) });
  yield event("message_stop", {});
}

const kinds = { 400: "invalid_request_error", 403: "permission_error", 404: "not_found_error", 413: "request_too_large", 429: "rate_limit_error" };
export const toError = (status, message) => ({ type: "error", error: { type: kinds[status] || "api_error", message } });
