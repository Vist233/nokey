#!/usr/bin/env node
// nokey on the command line: free models for the tools on this computer.
import { spawn } from "node:child_process";
import { basename } from "node:path";
import { createEndpoint, PORT, AUTO } from "./src/endpoint.js";
import { defaultKeysFile, keyStatuses, loadKeyServices, removeKey, saveKey } from "./src/keypool.js";

const HELP = `nokey: free AI models for the tools on your computer. No account, no key.

  nokey                     a free endpoint and the chat page at http://localhost:${PORT}
  nokey claude              starts Claude Code with free models
  nokey opencode            starts OpenCode with free models
  nokey PROGRAM ...         starts any program that reads OPENAI_BASE_URL or ANTHROPIC_BASE_URL
  nokey models              lists the free models
  nokey keys                lists optional no-card free-tier providers you can add keys for
  nokey keys set ID KEY     saves a free-tier key locally (~/.nokey/keys.json)
  nokey keys rm ID          removes a saved key

  --port 5000               another port          (options come first: nokey --port 5000 claude)
  --models A,B              use only these, in this order

Your settings are not changed: a tool started without nokey works as before.
What the tool sends, your code too, goes to free services, which may keep it and train on it. Nothing private.`;
const ROOM = 200_000, OUTPUT = 32_000;

const words = process.argv.slice(2), options = {};
while (words[0]?.startsWith("--") && words[0] !== "--help") { const name = words.shift().slice(2); if (!["port", "models"].includes(name) || !words.length) stop(HELP); options[name] = words.shift(); }
const [program, ...rest] = words, only = options.models?.split(",").map((s) => s.trim()).filter(Boolean) || [], port = Number(options.port ?? (program ? 0 : PORT));
if (!Number.isInteger(port) || port < 0 || port > 65535) stop("--port needs a number from 1 to 65535.");
if (["help", "--help", "-h"].includes(program)) { console.log(HELP); process.exit(); }
function stop(text) { console.error(text); process.exit(1); }

if (program === "keys") {
  const [action, id, key] = rest, file = defaultKeysFile();
  try {
    if (!action) {
      console.log(`Optional local free-key pool (no credit card required; keys stay on this computer)\nConfig file: ${file}\n`);
      for (const s of keyStatuses()) {
        const state = s.configured ? `${s.source} (${s.masked})` : "not set";
        console.log(`${s.id.padEnd(13)} ${state.padEnd(22)} ${s.env.padEnd(20)} ${s.signup} | ${s.note}\n${"".padEnd(14)}${s.page}`);
      }
      console.log(`\nAdd a key:    nokey keys set <id> <key>   (or export its env var)\nRemove a key: nokey keys rm <id>`);
    } else if (action === "set") {
      if (!id || !key) stop("Usage: nokey keys set <id> <key>");
      saveKey(id, key, file);
      console.log(`Saved key for "${id}" in ${file}.`);
    } else if (action === "rm" || action === "remove") {
      if (!id) stop("Usage: nokey keys rm <id>");
      removeKey(id, file);
      console.log(`Removed key for "${id}" from ${file}.`);
    } else stop("Usage: nokey keys [set <id> <key> | rm <id>]");
  } catch (e) { stop(e.message); }
  process.exit();
}

// What the program finds in its environment. Keys of the person stay out, so that nothing can be billed to them.
function surroundings(address) {
  const model = { name: "Auto (free)", limit: { context: ROOM, output: OUTPUT } }, claude = {
    ANTHROPIC_BASE_URL: address, ANTHROPIC_AUTH_TOKEN: "nokey", ANTHROPIC_API_KEY: "", ANTHROPIC_MODEL: AUTO, CLAUDE_CODE_SUBAGENT_MODEL: AUTO,
    ...Object.fromEntries(["OPUS", "SONNET", "HAIKU", "FABLE"].map((n) => [`ANTHROPIC_DEFAULT_${n}_MODEL`, AUTO])),
    CLAUDE_CODE_USE_BEDROCK: "", CLAUDE_CODE_USE_VERTEX: "", CLAUDE_CODE_USE_FOUNDRY: "",
    CLAUDE_CODE_MAX_CONTEXT_TOKENS: String(ROOM), CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(OUTPUT), CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", CLAUDE_CODE_ATTRIBUTION_HEADER: "0",
  };
  const opencode = { model: "nokey/auto", small_model: "nokey/auto", provider: { nokey: { npm: "@ai-sdk/openai-compatible", name: "nokey (free)", options: { baseURL: `${address}/v1`, apiKey: "nokey" }, models: { [AUTO]: model } } } };
  return { claude, all: { ...process.env, ...claude, OPENAI_BASE_URL: `${address}/v1`, OPENAI_API_BASE: `${address}/v1`, OPENAI_API_KEY: "nokey", OPENAI_MODEL: AUTO, OPENCODE_CONFIG_CONTENT: JSON.stringify(opencode) } };
}

let refused = 0; const answered = new Map(), quiet = Boolean(program), keyed = loadKeyServices();
const server = createEndpoint({ only, log: (line, model) => { if (model) answered.set(model, (answered.get(model) || 0) + 1); else refused++; if (!quiet) console.error(line); } });
await new Promise((ready) => { server.once("error", (e) => stop(e.code === "EADDRINUSE" ? `Port ${port} is taken. Is nokey running already? Otherwise: nokey --port ${port + 1}` : e.message)); server.listen(port, "127.0.0.1", ready); });
const address = `http://127.0.0.1:${server.address().port}`, local = address.replace("127.0.0.1", "localhost"), close = () => { server.close(); server.closeAllConnections(); };
const list = program && program !== "models" && !only.length ? [] : (await (await fetch(`${address}/v1/models`)).json()).data;
for (const name of only) if (!list.some((m) => m.id === name || m.id.slice(m.id.indexOf("/") + 1) === name)) stop(`There is no free model "${name}". See: nokey models`);

if (program === "models") { for (const m of list) if (m.id !== AUTO) console.log(`${m.id.padEnd(58)} ${m.name}`); close(); }
else if (!program) {
  const poolNote = keyed.length ? `  Key pool   ${keyed.map((s) => s.id).join(", ")} (+ anonymous pool)` : `  More quota run "nokey keys" to add optional free-tier keys (no card)`;
  console.log(`nokey: ${list.length - 1} free models\n\n  Chat page  ${local}\n  OpenAI     ${local}/v1\n  Anthropic  ${local}\n  Model      ${AUTO}\n  Key        any word\n${poolNote}\n\nLeave this window open. The services may keep what you ask: nothing private.`);
}
else {
  console.error("nokey: free models. The services may keep what the tool sends, your code too: nothing private.");
  const { claude, all } = surroundings(address);
  // Settings of the person can name another address; those given on the command line count more.
  // Claude Code would let the model judge which commands are safe. A free model is not good enough for that, so the person is asked.
  const args = basename(program) === "claude" ? ["--settings", JSON.stringify({ env: claude, permissions: { defaultMode: "default" } }), ...rest] : rest, child = spawn(program, args, { stdio: "inherit", env: all });
  process.on("SIGINT", () => {}); for (const s of ["SIGTERM", "SIGHUP"]) process.on(s, () => child.kill(s));
  child.on("error", (e) => { close(); stop(e.code === "ENOENT" ? `"${program}" is not installed on this computer. What nokey can do: nokey help` : e.message); });
  child.on("exit", (code, signal) => { close(); console.error(answered.size ? `nokey: answered by ${[...answered].map(([m, n]) => `${m} (${n})`).join(", ")}` : refused ? "nokey: no free model answered. The allowance of your internet address may be used up; try again later." : `nokey: "${program}" asked nokey nothing. It may use its own settings.`); process.exitCode = code ?? (signal ? 1 : 0); });
}
