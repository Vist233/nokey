import { providers, firstModels, readModels, autoOrder, strongModels, shortName, othersFirst } from "./providers.js";
import { listModels } from "./api.js";
import { conversation, work } from "./agent.js";
import { toolsFor, toolSystem } from "./tools.js";
import { markdown, setCodeBlock } from "./markdown.js";
import { chats as store, isChat, onTrouble, settings, saveSettings } from "./store.js";
import { icon } from "./icons.js";
import { t, pick, languageCode, toolName } from "./text.js";

const $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value); else if (key in node && key !== "style") node[key] = value; else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const PATIENCE_AUTO = 20_000, PATIENCE = 90_000; // how long a silent model is waited for
const MOST_PICKS = 4, IMAGE_SIDE = 1536, TEXT_LIMIT = 5_000_000, SENT_LIMIT = 200_000;
const GONE = [401, 402, 403, 404]; // the model is no longer free or no longer there
const removed = new Set();
let all = [], current = null, files = [], running = null, comparing = settings.picks.length > 1;
const models = new Map(providers.map((s) => [s.id, firstModels.filter((m) => m.provider === s.id)])), problems = new Map(), listed = new Set(), resting = new Map(); // resting: model -> time when it may be tried again

// Services and models

const custom = () => settings.custom && { id: "custom", name: t("custom"), base: settings.custom.base, free: () => true, best: [] };
const everyService = () => [...providers, custom()].filter(Boolean);
const service = (id) => everyService().find((s) => s.id === id);
const usableModels = () => everyService().flatMap((s) => models.get(s.id) || []);
const pickOf = (m) => `${m.provider}::${m.id}`;
// Until the list of a service has arrived, a model that was chosen earlier is believed to be there.
function modelOf(p) {
  const known = usableModels().find((m) => pickOf(m) === p), [provider, id] = p.split("::"), s = service(provider);
  return known || (s && id && !listed.has(provider) ? { provider, id, name: shortName(s, id) || id } : undefined);
}

async function loadModels(s) {
  const there = () => service(s.id)?.base === s.base; // the person may have removed or changed their server meanwhile
  try { const list = readModels(s, await listModels(s)); if (!there()) return; models.set(s.id, list); listed.add(s.id); problems.delete(s.id); } catch (error) { if (!there()) return; problems.set(s.id, error.message); }
  drawPicks();
}

// Answers

function content(turn) {
  const texts = turn.files.filter((f) => f.kind === "text").map((f) => settings.tools && isLong(f) ? `[The person attached the file ${f.name}, ${f.data.length} characters. Look into it with search_files, or work on all of it with run_code.] It begins:\n${f.data.slice(0, 600)}` : `File ${f.name}:\n\`\`\`\n${f.data}\n\`\`\``), text = [...texts, turn.text].filter(Boolean).join("\n\n");
  const images = turn.files.filter((f) => f.kind === "image");
  return images.length ? [{ type: "text", text }, ...images.map((f) => ({ type: "image_url", image_url: { url: f.data } }))] : text;
}
// Each model of a comparison remembers its own earlier answers; one that is new goes on from the first.
const answerOf = (turn, pick) => turn.answers.find((a) => a.pick === pick) || turn.answers[0];
function history(turns, pick) {
  const messages = settings.system ? [{ role: "system", content: settings.system }] : [];
  for (const turn of turns) {
    if (turn.role === "user") messages.push({ role: "user", content: content(turn) });
    else { const a = answerOf(turn, pick); if (a.text) messages.push({ role: "assistant", content: a.text }); else messages.pop(); }
  }
  return messages;
}

// The text files of a chat: what the person attached and what earlier answers made. A newer file replaces an older one of the same name.
const filesUntil = (turns, pick) => [...new Map(turns.flatMap((x) => x.files || answerOf(x, pick).made || []).filter((f) => f.kind === "text").map((f) => [f.name, f])).values()];
const LONGEST_LEAD = 400;
const LONG_FILE = 20_000; // characters; a longer file is not sent, the model searches in it
const isLong = (f) => f.kind === "text" && f.data.length > LONG_FILE;
async function answerOne(answer, messages, textFiles, sight, signal, changed) {
  const log = await conversation(messages), keep = (name, data) => { answer.made = [...(answer.made || []).filter((f) => f.name !== name), { kind: "text", name, data }]; changed(); }, tools = settings.tools ? toolsFor(textFiles, keep) : [], toolless = new Set();
  const auto = answer.pick === "auto", now = Date.now();
  let options = auto ? autoOrder(everyService(), usableModels(), sight, { tools: settings.tools, letters: messages.reduce((n, m) => n + (typeof m.content === "string" ? m.content : m.content.map((c) => c.text ?? "").join("")).length, 0) }) : [modelOf(answer.pick)].filter(Boolean);
  if (auto) { const awake = options.filter((m) => (resting.get(pickOf(m)) || 0) < now); options = awake.length ? awake : options; }
  if (!options.length) throw new Error(t(!sight ? "noModel" : usableModels().some((m) => m.sees) ? "tooLong" : "noSight"));
  let last;
  for (let i = 0; i < options.length; i++) {
    const model = options[i], s = service(model.provider), started = performance.now();
    Object.assign(answer, { service: s.name, name: model.name, text: "", thought: "" });
    const plain = s.plain || toolless.has(model), usable = plain ? [] : tools, system = [settings.system, usable.length ? toolSystem() : ""].filter(Boolean).join("\n\n");
    const on = {
      text(piece) { answer.text += piece; answer.first ??= performance.now() - started; changed(); }, thought(piece) { answer.thought += piece; changed(); },
      again() { if (answer.text.trim()) answer.thought += `${answer.text}\n`; answer.text = ""; changed(); },
      // A short word before the work is for the person; long ones are the model thinking aloud.
      before() { const words = answer.text.trim(); if (!words) return; if (words.length > LONGEST_LEAD) answer.thought += `${words}\n`; else if (!answer.lead?.includes(words)) answer.lead = [...(answer.lead || []), words]; answer.text = ""; changed(); },
      begin(call) { answer.steps.push({ id: call.id, name: call.name, input: Object.values(call.args).join(" "), result: "" }); changed(); },
      end(call, text, failed) { const step = answer.steps.findLast((x) => x.id === call.id); if (step) Object.assign(step, { result: text || " ", failed }); changed(); },
    };
    changed();
    try {
      answer.reason = await work({ log, service: s, model, system, tools: usable, signal, patience: auto ? PATIENCE_AUTO : PATIENCE, on });
      if (signal.aborted) answer.stopped = true;
      answer.seconds = (performance.now() - started) / 1000;
      return;
    } catch (error) {
      if (signal.aborted) { answer.stopped = true; return; }
      if (error.status === 400 && usable.length && /tool|function/i.test(error.message)) { toolless.add(model); i--; continue; }
      last = error; if (error.status === 504) othersFirst(options, model, everyService());
      if (answer.text || !auto) throw error; // half an answer is kept, not replaced
      resting.set(pickOf(model), Date.now() + (error.wait || (error.status === 504 ? 600_000 : GONE.includes(error.status) ? 3_600_000 : 30_000)));
      answer.skipped.push(`${model.name} (${s.name}): ${error.message}`);
    }
  }
  throw new Error(`${t("noModel")}\n${last.message}`);
}

async function respond() {
  const turns = current.turns, sight = turns.some((x) => x.role === "user" && x.files.some((f) => f.kind === "image")), chat = current;
  const turn = { role: "assistant", answers: settings.picks.map((p) => ({ pick: p, text: "", thought: "", steps: [], skipped: [] })) };
  const before = turns.slice();
  turns.push(turn);
  const mine = running = new AbortController(), signal = mine.signal;
  drawTalk(); drawSend();
  const view = (i) => $("talk").lastElementChild.querySelectorAll(".answer")[i]; // looked up each time: the page may have been drawn anew
  await Promise.all(turn.answers.map(async (answer, i) => {
    let waiting = false;
    const changed = () => { if (waiting) return; waiting = true; requestAnimationFrame(() => { waiting = false; if (chat === current) drawAnswer(view(i), answer, !answer.done); }); };
    try { await answerOne(answer, history(before, answer.pick), filesUntil(before, answer.pick), sight, signal, changed); } catch (error) { answer.error = error.message; }
    answer.done = true;
    if (chat === current) drawAnswer(view(i), answer, false);
  }));
  chat.changed = Date.now();
  if (!removed.has(chat.id)) await store.save(chat);
  if (running === mine) running = null;
  await loadChats(); drawSend();
}

async function send(text) {
  if (running || !(text.trim() || files.length)) return;
  if (!current) current = { id: crypto.randomUUID?.() ?? String(Date.now()) + Math.random(), title: (text.trim() || files[0].name).split("\n")[0].slice(0, 60), changed: Date.now(), turns: [] };
  running = new AbortController(); drawSend(); // no second message while this one is being saved
  current.turns.push({ role: "user", text: text.trim(), files });
  const from = $("input").getBoundingClientRect(), size = parseFloat(getComputedStyle($("input")).fontSize); files = []; $("input").value = ""; grow(); drawFiles();
  current.changed = Date.now();
  await store.save(current); await loadChats();
  const answered = respond(); fly(from, size); await answered;
}
async function again(index) { if (running) return; current.turns.length = index; await respond(); }
function edit(index) {
  if (running) return;
  const turn = current.turns[index];
  current.turns.length = index; files = turn.files; $("input").value = turn.text;
  drawTalk(); drawFiles(); grow(); $("input").focus();
}

// Drawing

const say = (node, picture, text) => { node.replaceChildren(icon(picture), el("span", {}, text)); return node; };
const small = (picture, text, action) => { const button = el("button", { type: "button", className: "plain", title: text, onclick: () => action(button) }); return say(button, picture, text); };
function copyButton(text) {
  return small("copy", t("copy"), async (button) => { await navigator.clipboard.writeText(text()); say(button, "copy", t("copied")); setTimeout(() => say(button, "copy", t("copy")), 1200); });
}
// The frame may not store anything, and a game that wants to keep a high score would stop there. It gets a memory that lasts as long as the frame.
const MEMORY = `<script>for (const name of ["localStorage", "sessionStorage"]) try { window[name].length; } catch { const all = new Map(), own = { getItem: (k) => all.get(String(k)) ?? null, setItem: (k, v) => { all.set(String(k), String(v)); }, removeItem: (k) => { all.delete(String(k)); }, clear: () => all.clear(), key: (i) => [...all.keys()][i] ?? null };
  Object.defineProperty(window, name, { value: new Proxy({}, { get: (o, k) => (k === "length" ? all.size : own[k] ?? all.get(k)), set: (o, k, v) => { all.set(String(k), String(v)); return true; }, deleteProperty: (o, k) => { all.delete(k); return true; }, has: (o, k) => k in own || all.has(k), ownKeys: () => [...all.keys()], getOwnPropertyDescriptor: (o, k) => (all.has(k) ? { value: all.get(k), writable: true, enumerable: true, configurable: true } : undefined) }) }); }<\/script>`;
// HTML and SVG from a model can be tried out in a frame that has no access to this page or its chats.
function codeBlock(language, code, closed) {
  const body = el("pre", {}, el("code", {}, code)), box = el("div", { className: "block" }), right = el("span", {}, copyButton(() => code));
  if (closed && (language === "html" || language === "svg")) {
    const button = el("button", { type: "button", className: "plain", onclick: () => {
      const frame = box.querySelector("iframe");
      if (frame) frame.replaceWith(body); else body.replaceWith(el("iframe", { sandbox: "allow-scripts", srcdoc: language === "html" ? code.replace(/^\s*(<!doctype[^>]*>)?/i, (start) => start + MEMORY) : code, title: t("run") }));
      button.textContent = t(frame ? "run" : "code");
    } }, t("run"));
    right.prepend(button);
  }
  box.append(el("header", {}, language || t("code"), right), body);
  return box;
}
setCodeBlock(codeBlock);

// The pages that the model was given, one for each site. An answer that already names addresses needs no second list.
function sources(answer) {
  if (/https?:\/\//.test(answer.text)) return [];
  const given = (answer.steps || []).filter((s) => !s.failed && ["web_search", "read_page"].includes(s.name)).flatMap((s) => `${s.input}\n${s.result}`.match(/https?:\/\/[^\s)\]"'<>]+/g) || []), sites = new Map();
  for (const url of given) { const site = URL.canParse(url) && new URL(url).hostname.replace(/^www\./, ""); if (site && !sites.has(site)) sites.set(site, url); }
  return [...sites.values()].slice(0, 5);
}
function drawAnswer(view, answer, live) {
  // On the left what happened, on the right what came out of it.
  const ledger = [el("header", {}, el("b", {}, answer.name || t("auto")), el("small", {}, answer.service || ""), live && !answer.text ? el("span", { className: "pulse", role: "status", ariaLabel: t("thinking") }) : null)], body = [...(answer.lead || []).map((words) => el("div", { className: "lead" }, markdown(words))), el("div", { className: "text" }, markdown(answer.text))];
  if (answer.thought) ledger.push(el("details", { className: "thoughts", open: view.querySelector(".thoughts")?.open || false }, el("summary", {}, t(live && !answer.text ? "thinking" : "thought")), el("div", {}, answer.thought.slice(-20_000))));
  const open = [...view.querySelectorAll(".steps details")].map((d) => d.open);
  if (answer.steps?.length) ledger.push(el("div", { className: "steps" }, answer.steps.map((s, i) => el("details", { open: Boolean(open[i]), className: s.failed ? "failed" : !s.result && live ? "now" : "" }, el("summary", {}, icon(s.name), el("b", {}, toolName(s.name)), el("span", {}, ` ${s.input.slice(0, 160)}`)), el("div", {}, s.result.slice(0, 4000))))));
  const from = live ? [] : sources(answer);
  if (from.length) ledger.push(el("div", { className: "sources" }, from.map((url) => el("a", { href: url, target: "_blank", rel: "noopener noreferrer", title: url }, new URL(url).hostname.replace(/^www\./, "")))));
  if (answer.made?.length) body.push(el("div", { className: "made" }, answer.made.map((f) => el("button", { type: "button", onclick: () => saveFile(f.name.replace(/[\\/:*?"<>|]/g, " "), "text/plain", f.data) }, f.name))));
  // A page that came as a file can be tried out like one in the text.
  if (!live && !/```(html|svg)/.test(answer.text)) for (const f of answer.made || []) if (/\.(html?|svg)$/i.test(f.name)) body.push(el("div", { className: "text page" }, codeBlock(/svg$/i.test(f.name) ? "svg" : "html", f.data, true)));
  if (answer.error) body.push(el("p", { className: "bad", style: "white-space:pre-wrap" }, answer.error));
  if (answer.reason === "length") body.push(el("p", { className: "soft" }, t("cutOff")));
  if (!live) {
    const facts = [answer.seconds && `${answer.seconds.toFixed(1)} s`, answer.stopped && t("stopped")].filter(Boolean).join(" · ");
    body.push(el("div", { className: "under" }, copyButton(() => answer.text), small("again", t("again"), () => again(current.turns.findIndex((x) => x.answers?.includes(answer)))), el("span", {}, facts),
      answer.skipped.length ? el("span", { className: "skipped", title: answer.skipped.join("\n") }, `${answer.skipped.length} ${t("busy")}`) : null));
  }
  view.classList.toggle("live", live);
  view.replaceChildren(el("div", { className: "ledger" }, ledger), el("div", {}, body));
}

// Short words are set large. Chinese signs count double, they are twice as wide.
const measure = (text) => { const n = [...text].reduce((sum, c) => sum + (c > "\u2e80" ? 2 : 1), 0); return n > 150 || text.split("\n").length > 4 ? "essay" : n > 34 ? "long" : ""; };
// The question flies from where it was written to its place as a headline.
function fly(from, size) {
  const to = [...$("talk").querySelectorAll(".bubble")].at(-1); if (!to || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = to.getBoundingClientRect(), k = size / parseFloat(getComputedStyle(to).fontSize); to.animate([{ transform: `translate(${from.x - box.x}px, ${from.y - box.y}px) scale(${k})` }, { transform: "none" }], { duration: 460, easing: "cubic-bezier(.2, .9, .2, 1)" });
}
function drawTalk() {
  $("input").placeholder = t(current ? "more" : "hello");
  document.body.classList.toggle("fresh", !current); grow();
  if (!current) return $("talk").replaceChildren();
  $("talk").replaceChildren(...current.turns.map((turn, index) => {
    if (turn.role === "user") return el("div", { className: "turn user" }, turn.files.map((f) => f.kind === "image" ? el("img", { src: f.data, alt: f.name }) : el("span", { className: "file" }, f.name)), turn.text ? el("div", { className: `bubble ${measure(turn.text)}` }, turn.text) : null,
      el("div", { className: "under" }, copyButton(() => turn.text), small("pen", t("edit"), () => edit(index))));
    const box = el("div", { className: turn.answers.length > 1 ? "turn many" : "turn", style: `--n:${turn.answers.length}` });
    for (const answer of turn.answers) { const view = el("article", { className: "answer" }); drawAnswer(view, answer, Boolean(running) && !answer.done && index === current.turns.length - 1); box.append(view); }
    return box;
  }));
  // The last question stands at the top, its answer grows below it.
  const last = [...$("talk").querySelectorAll(".user")].at(-1); $("talk").scrollTop = last ? last.offsetTop - $("talk").offsetTop : 0;
}
function drawSend() { say($("send"), running ? "stop" : "up", t(running ? "stop" : "send")).title = t(running ? "stop" : "send"); }
function drawFiles() { $("files").replaceChildren(...files.map((f, i) => el("span", { className: "file" }, f.kind === "image" ? el("img", { src: f.data, alt: "" }) : null, f.name, el("button", { type: "button", className: "plain", ariaLabel: t("remove"), onclick: () => { files.splice(i, 1); drawFiles(); } }, "✕")))); }
// One row: Auto, the strong models that are there now, the person's own, and what else is chosen. Pressing one chooses it; while comparing, up to four.
let rowMoved = false; // by the person; then it stays where they left it
function drawPicks() {
  const { picks } = settings, keep = picks.filter((p) => p === "auto" || modelOf(p)), row = $("picks"), at = row.scrollLeft, held = row.contains(document.activeElement) && document.activeElement.dataset.pick;
  settings.picks = keep.length ? keep : ["auto"];
  const own = models.get("custom") || [], choices = [{ pick: "auto", name: t("auto"), about: t("autoText") }, ...[...strongModels(providers, usableModels()), ...own].map((m) => ({ pick: pickOf(m), name: m.name, about: `${service(m.provider).name}${m.sees ? ` · ${t("sees")}` : ""}` }))];
  for (const p of settings.picks) if (!choices.some((c) => c.pick === p)) choices.push({ pick: p, name: modelOf(p).name, about: service(modelOf(p).provider).name });
  row.replaceChildren(...choices.map(({ pick: p, name, about }) => el("button", { type: "button", title: about, "data-pick": p, ariaPressed: String(settings.picks.includes(p)), onclick: () => choose(p) }, name)));
  row.scrollLeft = at; row.ariaLabel = t("models");
  const chosen = row.querySelector("[aria-pressed=true]").getBoundingClientRect(), seen = row.getBoundingClientRect(); // the chosen one stays in sight
  if (!rowMoved && (chosen.left < seen.left || chosen.right > seen.right)) row.scrollLeft += chosen.left - seen.left - 12;
  if (held) [...row.children].find((b) => b.dataset.pick === held)?.focus({ preventScroll: true });
  $("compare").textContent = t("compare"); $("compare").title = t("compareText"); $("compare").ariaPressed = String(comparing);
}
function choose(p) {
  const { picks } = settings, on = picks.includes(p);
  if (comparing && (on ? picks.length === 1 : picks.length === MOST_PICKS)) return;
  saveSettings({ picks: !comparing ? [p] : on ? picks.filter((x) => x !== p) : [...picks, p] }); drawPicks();
}
async function loadChats() {
  all = await store.all(); say($("menu"), "menu", t("menu")); $("menu").hidden = !all.length; if (all.length) $("menu").lastElementChild.append(el("sup", {}, String(all.length))); $("menu").ariaLabel = t("menu");
  $("chats").replaceChildren(...all.map((c) => el("div", { className: c.id === current?.id ? "now" : "" }, el("button", { type: "button", title: c.title, onclick: () => show(c) }, c.title),
    el("button", { type: "button", ariaLabel: `${t("remove")}: ${c.title}`, onclick: () => ask(t("removeAsk"), c.title, t("remove"), async () => { removed.add(c.id); await store.remove(c.id); if (c.id === current?.id) show(null); else loadChats(); }) }, "✕"))));
}
function show(chat) { running?.abort(); running = null; current = chat; document.body.classList.remove("open"); drawTalk(); drawSend(); loadChats(); $("input").focus(); }

// Dialogs

const closeButton = () => el("div", { className: "row end" }, el("button", { type: "button", onclick: () => $("dialog").close() }, t("close")));
function dialog(...content) { $("dialog").replaceChildren(...content.flat()); if (!$("dialog").open) $("dialog").showModal(); }
function ask(title, text, label, action) { dialog(el("h2", {}, title), el("p", { className: "soft" }, text), el("div", { className: "row end" }, el("button", { type: "button", onclick: () => $("dialog").close() }, t("cancel")), el("button", { type: "button", className: "main", onclick: () => { $("dialog").close(); action(); } }, label))); }

// The services and what they allow, and a server of the person's own.
function servicesPart() {
  const result = (s, node) => { const n = models.get(s.id)?.length; node.className = problems.has(s.id) ? "bad" : "soft"; node.textContent = problems.get(s.id) || (n ? `${n} ${t(n === 1 ? "work" : "works")}` : ""); };
  const card = (s) => { const state = el("small"); result(s, state); return el("section", { className: "service" }, el("header", {}, el("a", { href: s.page, target: "_blank", rel: "noopener noreferrer" }, s.name), state), el("p", { className: "soft" }, pick(s.limit))); };
  const base = el("input", { placeholder: "http://localhost:11434/v1", ariaLabel: t("address"), value: settings.custom?.base || "" }), state = el("small", { className: "soft" });
  if (settings.custom) result({ id: "custom" }, state);
  const saveCustom = async () => {
    const address = base.value.trim().replace(/\/+$/, "");
    models.delete("custom"); problems.delete("custom"); listed.delete("custom"); saveSettings({ custom: address ? { base: address } : null });
    state.className = "soft"; state.textContent = address ? t("checking") : "";
    if (address) { await loadModels(custom()); result({ id: "custom" }, state); }
    drawPicks();
  };
  return [el("h3", {}, t("services")), ...providers.map(card), el("section", { className: "service" }, el("header", {}, el("span", {}, t("custom")), state), el("div", { className: "row" }, base, el("button", { type: "button", onclick: saveCustom }, t("save"))))];
}

function saveFile(name, type, text) { const a = el("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); }
function settingsDialog() {
  const choice = (name, options) => el("select", { ariaLabel: t(name), onchange: (e) => { saveSettings({ [name === "look" ? "theme" : "language"]: e.target.value }); start(); settingsDialog(); } }, options.map(([value, label]) => el("option", { value, selected: value === settings[name === "look" ? "theme" : "language"] }, label)));
  const message = el("p", { className: "bad" });
  const load = el("input", { type: "file", accept: ".json", hidden: true, onchange: async () => {
    try {
      const data = JSON.parse(await load.files[0].text());
      if (data.nokey !== 1 || !Array.isArray(data.chats) || !data.chats.every(isChat)) throw new Error();
      for (const c of data.chats) await store.save(c);
      await loadChats(); $("dialog").close();
    } catch { message.textContent = t("notBackup"); }
  } });
  dialog(el("h2", {}, t("settings")), el("h3", {}, t("system")), el("textarea", { rows: 3, placeholder: t("systemHint"), value: settings.system, ariaLabel: t("system"), oninput: (e) => saveSettings({ system: e.target.value.trim() }) }),
    el("div", { className: "row" }, el("label", {}, t("look"), choice("look", [["", t("likeSystem")], ["light", t("light")], ["dark", t("dark")]])), el("label", {}, t("language"), choice("language", [["", t("likeSystem")], ["en", "English"], ["zh", "中文"]]))), servicesPart(),
    el("h3", {}, t("backup")), el("div", { className: "row" }, el("button", { type: "button", onclick: () => saveFile("nokey-chats.json", "application/json", JSON.stringify({ nokey: 1, chats: all })) }, t("exportAll")), el("button", { type: "button", onclick: () => load.click() }, t("importAll")), load,
      current ? el("button", { type: "button", onclick: () => saveFile(`${current.title.replace(/[\\/:*?"<>|]/g, " ")}.md`, "text/markdown", asMarkdown(current)) }, t("download")) : null), message, closeButton());
}
const asMarkdown = (chat) => `# ${chat.title}\n\n${chat.turns.map((x) => x.role === "user" ? `> ${x.text.replaceAll("\n", "\n> ")}` : x.answers.map((a) => `**${a.name || ""}**\n\n${a.text}`).join("\n\n")).join("\n\n")}\n`;

// Files

async function smaller(file) {
  const picture = await createImageBitmap(file), scale = Math.min(1, IMAGE_SIDE / Math.max(picture.width, picture.height)), canvas = el("canvas", { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
  const paint = canvas.getContext("2d"); paint.fillStyle = "#fff"; paint.fillRect(0, 0, canvas.width, canvas.height); paint.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.88);
}
async function take(list) {
  for (const file of list) {
    try {
      if (file.type.startsWith("image/")) { files.push({ kind: "image", name: file.name, data: await smaller(file) }); continue; }
      const most = settings.tools ? TEXT_LIMIT : SENT_LIMIT; if (file.size > most) { note(`${file.name} ${t("tooBig")} ${most / 1000} KB`, true); continue; }
      files.push({ kind: "text", name: file.name, data: new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()) });
    } catch { note(`${file.name} ${t("notText")}`, true); }
  }
  drawFiles();
}

// Start

function note(text, bad = false) { $("notice").textContent = text; $("notice").className = bad ? "bad" : ""; }
function grow() { $("input").className = measure($("input").value); $("input").style.height = "auto"; $("input").style.height = `${$("input").scrollHeight}px`; }
function start() {
  document.documentElement.lang = languageCode();
  document.documentElement.classList.toggle("dark", settings.theme ? settings.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
  say($("new"), "plus", t("newChat")); say($("deploy"), "terminal", t("deploy")); $("deploy").href = t("deployUrl"); say($("settings"), "gear", t("settings")); $("side").querySelector("h2").textContent = t("menu"); say($("shade"), "close", t("close"));
  say($("tools"), "tools", t("tools")); $("tools").title = t("toolsText"); $("tools").ariaPressed = String(settings.tools);
  $("attach").replaceChildren(icon("plus")); $("attach").title = $("attach").ariaLabel = t("attach"); $("input").ariaLabel = t("message");
  note(t("privacy")); drawPicks(); drawTalk(); drawSend(); loadChats();
}
$("new").onclick = () => show(null); $("settings").onclick = settingsDialog;
$("menu").onclick = () => document.body.classList.add("open"); addEventListener("keydown", (e) => { if (e.key === "Escape") document.body.classList.remove("open"); }); $("shade").onclick = () => document.body.classList.remove("open");
$("write").onsubmit = (e) => { e.preventDefault(); if (running) running.abort(); else send($("input").value); };
$("input").oninput = grow;
$("input").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send($("input").value); } };
$("input").onpaste = (e) => { if (e.clipboardData.files.length) { e.preventDefault(); take(e.clipboardData.files); } };
for (const kind of ["pointerdown", "wheel", "keydown"]) $("picks").addEventListener(kind, () => { rowMoved = true; }, { passive: true });
$("picks").onwheel = (e) => { const row = $("picks"), at = row.scrollLeft; if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; row.scrollLeft += e.deltaY; if (row.scrollLeft !== at) e.preventDefault(); };
$("compare").onclick = () => { comparing = !comparing; if (!comparing) saveSettings({ picks: settings.picks.slice(0, 1) }); drawPicks(); };
$("tools").onclick = () => { saveSettings({ tools: !settings.tools }); $("tools").ariaPressed = String(settings.tools); };
$("attach").onclick = () => $("file").click(); $("file").onchange = async () => { await take($("file").files); $("file").value = ""; };
addEventListener("dragover", (e) => e.preventDefault()); addEventListener("drop", (e) => { e.preventDefault(); take(e.dataTransfer.files); });
onTrouble(() => note(t("notStored"), true));
start(); $("input").focus();
for (const s of everyService()) loadModels(s);
