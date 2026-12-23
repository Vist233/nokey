// One streaming chat request to a service that speaks the OpenAI format.

export class ServiceError extends Error {
  constructor(message, status, wait) { super(message); this.status = status; this.wait = wait; }
}

function waitTime(response) {
  const seconds = Number(response.headers.get("retry-after"));
  return seconds > 0 ? seconds * 1000 : response.status === 429 ? 60_000 : 0;
}

export async function failure(response) {
  let text = await response.text();
  try { const body = JSON.parse(text); const e = (Array.isArray(body) ? body[0] : body).error ?? body; text = typeof e === "string" ? e : (typeof e.metadata?.raw === "string" && e.metadata.raw) || e.message || text; } catch { /* plain text */ }
  return new ServiceError(`${response.status} ${text}`.slice(0, 400), response.status, waitTime(response));
}

const headers = (key) => ({ "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) });

export async function listModels(service, key) {
  const response = await fetch(`${service.base}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
  if (!response.ok) throw await failure(response);
  return response.json();
}

// Splits a stream of bytes into the data of its server-sent events.
export async function* events(body) {
  const reader = body.getReader(), decoder = new TextDecoder();
  let rest = "";
  while (true) {
    const { done, value } = await reader.read();
    rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = rest.split(/\r?\n/);
    rest = done ? "" : lines.pop();
    for (const line of lines) if (line.startsWith("data:")) yield line.slice(5).trim();
    if (done) return;
  }
}

// Calls `onText(text, thought)` for each piece. Returns why the model stopped. Gives up when nothing arrives for `patience` milliseconds.
export async function chat(service, key, model, messages, signal, patience, onText) {
  const silence = new AbortController();
  let timer;
  const heard = () => { clearTimeout(timer); timer = setTimeout(() => silence.abort(), patience); };
  heard();
  try {
    return await read(service, key, model, messages, AbortSignal.any([signal, silence.signal]), (...piece) => { heard(); onText(...piece); });
  } catch (error) {
    if (silence.signal.aborted && !signal.aborted) throw new ServiceError(`no answer for ${patience / 1000} seconds`, 504, 0);
    throw error;
  } finally { clearTimeout(timer); }
}

async function read(service, key, model, messages, signal, onText) {
  const response = await fetch(`${service.base}/chat/completions`, { method: "POST", signal, headers: headers(key), body: JSON.stringify({ model, messages, stream: true }) });
  if (!response.ok) throw await failure(response);
  let reason = "", any = false;
  for await (const data of events(response.body)) {
    if (data === "[DONE]") break;
    let piece;
    try { piece = JSON.parse(data); } catch { continue; }
    if (piece.error) throw new ServiceError(piece.error.message || "the service stopped", Number(piece.error.code) || 500, 0);
    const choice = piece.choices?.[0];
    if (!choice) continue;
    const thought = choice.delta?.reasoning ?? choice.delta?.reasoning_content ?? "", text = choice.delta?.content ?? "";
    if (text) any = true;
    if (text || thought) onText(text, thought);
    reason = choice.finish_reason || reason;
  }
  if (!any) throw new ServiceError("empty answer", 502, 0);
  return reason;
}
