// What a service that speaks the OpenAI format says about its models and its troubles.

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

export async function listModels(service, options) {
  if (service.fixed) return service.fixed;
  const headers = service.headers ? { ...service.headers, ...options?.headers } : options?.headers;
  const response = await fetch(`${service.base}/models`, headers ? { ...options, headers } : options);
  if (!response.ok) throw await failure(response);
  return response.json();
}
