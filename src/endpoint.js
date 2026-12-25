// Free models for the tools on the person's own computer, in the OpenAI format (http://127.0.0.1:4141/v1) and in the Anthropic format (http://127.0.0.1:4141).
// It passes questions on to the services of providers.js and needs no key.
import { createServer } from "node:http";
import { providers, localOnly, readModels, autoOrder } from "./providers.js";
import { failure, ServiceError } from "./api.js";
import { toChat, toMessage, toEvents, toError } from "./messages.js";

export const PORT = 4141, AUTO = "auto";
const PATIENCE = 45_000, LIST_LIFE = 3_600_000, MOST_BYTES = 40_000_000, LETTERS_PER_TOKEN = 3;
export const nameOf = (m) => `${m.provider}/${m.id}`;

// What a question needs from a model.
function needs(body) {
  const parts = (body.messages || []).flatMap((m) => (Array.isArray(m.content) ? m.content : []));
  const pictures = parts.some((p) => p?.type === "image_url"), letters = JSON.stringify(body.messages || [], (key, value) => (key === "image_url" ? "" : value)).length + JSON.stringify(body.tools || []).length;
  return { pictures, tools: Boolean(body.tools?.length), context: letters / LETTERS_PER_TOKEN };
}
// What the services write themselves here is mostly an advertisement.
const used = () => new ServiceError("nokey: the free allowance of your internet address is used up for now. The services count by the hour or the minute; try again later.", 429, 60_000);
const says = (part) => Boolean(part && (part.content || part.reasoning || part.reasoning_content || part.tool_calls?.length));

// Reads the beginning of a stream until the model has said something, so that a full or broken service can still be replaced. Returns what was read.
async function beginning(reader) {
  const decoder = new TextDecoder(), read = []; let rest = "";
  while (true) {
    const { done, value } = await reader.read();
    if (value) read.push(value);
    rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = rest.split(/\r?\n/); rest = lines.pop();
    for (const line of done ? [...lines, rest] : lines) {
      if (!line.startsWith("data:")) continue;
      let piece; try { piece = JSON.parse(line.slice(5)); } catch { continue; }
      if (piece.error) throw new ServiceError(piece.error.message || "the service stopped", Number(piece.error.code) || 502, 0);
      if (says(piece.choices?.[0]?.delta)) return { read, model: piece.model };
    }
    if (done) throw new ServiceError("empty answer", 502, 0);
  }
}

export function createEndpoint({ services = [...providers, ...localOnly], only = [], log = () => {}, patience = PATIENCE } = {}) {
  const resting = new Map(); let known = null, loaded = 0;
  async function models() {
    if (known && Date.now() - loaded < LIST_LIFE) return known;
    const lists = await Promise.all(services.map(async (s) => {
      try { const r = await fetch(`${s.base}/models`, { signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw await failure(r); return readModels(s, await r.json()); }
      catch (error) { log(`${s.name}: no list of models (${error.message})`); return known?.filter((m) => m.provider === s.id) || []; }
    }));
    known = lists.flat(); loaded = known.length ? Date.now() : 0;
    return known;
  }
  async function choose(body) {
    const all = await models();
    if (body.model && body.model !== AUTO && !/^claude-/.test(body.model)) {
      const one = all.find((m) => nameOf(m) === body.model) || all.find((m) => m.id === body.model);
      if (!one) throw new ServiceError(`There is no free model "${body.model}". GET /v1/models lists them; "auto" picks one.`, 404, 0);
      return [one];
    }
    const want = needs(body), can = (m) => (!want.tools || m.tools) && (!want.pictures || m.sees) && m.room > want.context, fit = all.filter(can);
    const order = only.length ? only.map((name) => fit.find((m) => nameOf(m) === name || m.id === name)).filter(Boolean) : autoOrder(services, fit, want.pictures);
    if (!order.length) throw new ServiceError(all.length ? "No free model can take this question (too long, or with pictures or tools that none of the chosen models takes)." : "None of the free services can be reached.", 503, 0);
    const awake = order.filter((m) => (resting.get(nameOf(m)) || 0) < Date.now());
    return awake.length ? awake : order;
  }
  async function ask(model, body, left) {
    const s = services.find((x) => x.id === model.provider), silence = new AbortController(), timer = setTimeout(() => silence.abort(), patience);
    try {
      const { max_tokens: most, ...rest } = body, r = await fetch(`${s.base}/chat/completions`, { method: "POST", signal: AbortSignal.any([left, silence.signal]), headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...rest, ...(most ? { max_tokens: Math.min(most, model.output) } : {}), model: model.id }) });
      if (!r.ok) throw await failure(r);
      if (body.stream) { const reader = r.body.getReader(); return { reader, ...(await beginning(reader)) }; }
      const answer = await r.json();
      if (answer.error) throw new ServiceError(answer.error.message || "the service stopped", Number(answer.error.code) || 502, 0);
      if (!says(answer.choices?.[0]?.message)) throw new ServiceError("empty answer", 502, 0);
      return { answer, model: answer.model };
    } catch (error) {
      if (silence.signal.aborted && !left.aborted) throw new ServiceError(`no answer for ${patience / 1000} seconds`, 504, 0);
      throw error instanceof ServiceError || left.aborted ? error : new ServiceError(error.message, 502, 0);
    } finally { clearTimeout(timer); }
  }
  async function* whole(got) { yield* got.read; while (true) { const { done, value } = await got.reader.read(); if (done) return; yield value; } }
  // `messages`: the tool speaks the Anthropic format.
  async function complete(body, response, messages) {
    const gone = new AbortController(); response.on("close", () => gone.abort());
    const options = await choose(body), began = Date.now(), tried = [];
    for (const model of options) {
      let got;
      try { got = await ask(model, body, gone.signal); } catch (error) {
        if (gone.signal.aborted) return;
        resting.set(nameOf(model), Date.now() + (error.wait || (error.status === 504 ? 600_000 : [401, 402, 403, 404].includes(error.status) ? LIST_LIFE : 30_000)));
        tried.push({ name: nameOf(model), why: error.message, full: error.status === 429 }); log(`  ${nameOf(model)}: ${error.message}`);
        if (options.length === 1) throw error.status === 429 ? used() : error;
        continue;
      }
      const name = got.model || model.id, real = name === model.id ? "" : ` (answered by ${name})`;
      log(`${nameOf(model)}${real}  ${((Date.now() - began) / 1000).toFixed(1)} s`, name);
      const headers = { "x-nokey-model": encodeURI(name), "x-nokey-service": model.provider };
      if (got.answer) return send(response, 200, messages ? toMessage(got.answer, name) : got.answer, headers);
      response.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", ...headers });
      try { for await (const piece of messages ? toEvents(whole(got), name) : whole(got)) if (!response.write(piece) && !response.destroyed) await new Promise((next) => { response.once("drain", next); response.once("close", next); }); response.end(); }
      catch (error) { if (!gone.signal.aborted) { log(`  ${nameOf(model)} broke off: ${error.message}`); response.destroy(); } }
      return;
    }
    throw tried.some((t) => t.full) ? used() : new ServiceError(`None of the free models answers at the moment. Try again in a minute.\n${tried.map((t) => `${t.name}: ${t.why}`).join("\n")}`, 503, 60_000);
  }
  return createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://x");
    try {
      // Only programs of this computer: no other address, and no web page the person happens to visit.
      if (!isHere(request.headers.host) || (request.headers.origin && !isHere(URL.parse(request.headers.origin)?.host))) throw new ServiceError("Only programs on this computer may ask.", 403, 0);
      if (request.method === "GET" && /^(\/v1)?\/models\/?$/.test(pathname)) return send(response, 200, { object: "list", data: [{ id: AUTO, object: "model", owned_by: "nokey" }, ...(await models()).map((m) => ({ id: nameOf(m), object: "model", owned_by: m.provider, name: m.name, context_length: Math.floor(m.room) }))] });
      if (request.method === "POST" && /^(\/v1)?\/chat\/completions\/?$/.test(pathname)) return await complete(await bodyOf(request), response);
      if (request.method === "POST" && pathname === "/v1/messages") return await complete(toChat(await bodyOf(request)), response, true);
      throw new ServiceError("nokey answers GET /v1/models, POST /v1/chat/completions and POST /v1/messages.", 404, 0);
    } catch (error) {
      if (response.headersSent) return response.destroy();
      const status = error.status >= 400 && error.status < 600 ? error.status : 500;
      send(response, status, pathname.startsWith("/v1/messages") ? toError(status, error.message) : { error: { message: error.message, type: "nokey", code: status } }, { ...(error.wait ? { "retry-after": Math.ceil(error.wait / 1000) } : {}), "x-should-retry": "false" }); // nokey has tried them all; a tool that repeats in silence looks frozen
    }
  });
}
const isHere = (host = "") => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host);
function send(response, status, value, headers = {}) { response.writeHead(status, { "content-type": "application/json; charset=utf-8", ...headers }); response.end(JSON.stringify(value)); }
async function bodyOf(request) {
  const parts = []; let size = 0;
  for await (const part of request) { size += part.length; if (size > MOST_BYTES) throw new ServiceError("The question is too large.", 413, 0); parts.push(part); }
  let body; try { body = JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { throw new ServiceError("The question is not JSON.", 400, 0); }
  if (!Array.isArray(body?.messages)) throw new ServiceError("messages is missing.", 400, 0);
  return body;
}
