import { providers, firstModels, readModels, autoOrder } from "./providers.js";
import { chat as request, listModels } from "./api.js";
import { markdown, setCodeBlock } from "./markdown.js";
import { chats as store, settings, saveSettings } from "./store.js";
import { t, pick, examples, languageCode } from "./text.js";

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
const MOST_PICKS = 4, IMAGE_SIDE = 1536, TEXT_LIMIT = 200_000;
const removed = new Set();
let all = [], current = null, files = [], running = null;
const models = new Map([["kilo", firstModels]]), problems = new Map(), listed = new Set(), resting = new Map(); // resting: model -> time when it may be tried again

// Services and models

const custom = () => settings.custom && { id: "custom", name: t("custom"), base: settings.custom.base, keyless: true, free: () => true, best: [] };
const everyService = () => [...providers, custom()].filter(Boolean);
const service = (id) => everyService().find((s) => s.id === id);
const keyOf = (s) => (s.id === "custom" ? settings.custom.key : settings.keys[s.id]) || "";
const usable = () => everyService().filter((s) => s.keyless || keyOf(s));
const usableModels = () => usable().flatMap((s) => models.get(s.id) || []);
const pickOf = (m) => `${m.provider}::${m.id}`;
const modelOf = (p) => usableModels().find((m) => pickOf(m) === p);

async function loadModels(s) {
  try { models.set(s.id, readModels(s, await listModels(s, keyOf(s)))); listed.add(s.id); problems.delete(s.id); } catch (error) { problems.set(s.id, error.message); if (!s.keyless) models.delete(s.id); }
  if (!running) drawPicks();
}

// Answers

function content(turn) {
  const texts = turn.files.filter((f) => f.kind === "text").map((f) => `File ${f.name}:\n\`\`\`\n${f.data}\n\`\`\``), text = [...texts, turn.text].filter(Boolean).join("\n\n");
  const images = turn.files.filter((f) => f.kind === "image");
  return images.length ? [{ type: "text", text }, ...images.map((f) => ({ type: "image_url", image_url: { url: f.data } }))] : text;
}
// Each column of a comparison remembers its own earlier answers.
function history(turns, column) {
  const messages = settings.system ? [{ role: "system", content: settings.system }] : [];
  for (const turn of turns) {
    if (turn.role === "user") messages.push({ role: "user", content: content(turn) });
    else { const a = turn.answers[column] || turn.answers[0]; if (a.text) messages.push({ role: "assistant", content: a.text }); else messages.pop(); }
  }
  return messages;
}

async function answerOne(answer, messages, sight, signal, changed) {
  const auto = answer.pick === "auto", now = Date.now();
  let options = auto ? autoOrder(usable(), usableModels(), sight) : [modelOf(answer.pick)].filter(Boolean);
  if (auto) { const awake = options.filter((m) => (resting.get(pickOf(m)) || 0) < now); options = awake.length ? awake : options; }
  if (!options.length) throw new Error(t(sight ? "noSight" : "noModel"));
  let last;
  for (const model of options) {
    const s = service(model.provider), started = performance.now();
    Object.assign(answer, { service: s.name, name: model.name, text: "", thought: "" });
    changed();
    try {
      answer.reason = await request(s, keyOf(s), model.id, messages, signal, auto ? PATIENCE_AUTO : PATIENCE, (text, thought) => { answer.text += text; answer.thought += thought; answer.first ??= performance.now() - started; changed(); });
      answer.seconds = (performance.now() - started) / 1000;
      return;
    } catch (error) {
      if (signal.aborted) { answer.stopped = true; return; }
      last = error;
      if (answer.text || !auto) throw error; // half an answer is kept, not replaced
      resting.set(pickOf(model), Date.now() + (error.wait || (error.status === 504 ? 600_000 : 30_000)));
      answer.skipped.push(`${model.name} (${s.name}): ${error.message}`);
    }
  }
  throw new Error(`${t("noModel")}\n${last.message}`);
}

async function respond() {
  const turns = current.turns, sight = turns.some((x) => x.role === "user" && x.files.some((f) => f.kind === "image")), chat = current;
  const turn = { role: "assistant", answers: settings.picks.map((p) => ({ pick: p, text: "", thought: "", skipped: [] })) };
  const before = turns.slice();
  turns.push(turn);
  const mine = running = new AbortController(), signal = mine.signal;
  drawTalk(); drawSend();
  const views = [...$("talk").lastElementChild.querySelectorAll(".answer")];
  await Promise.all(turn.answers.map(async (answer, i) => {
    let waiting = false;
    const changed = () => { if (waiting) return; waiting = true; requestAnimationFrame(() => { waiting = false; if (chat === current) keepBottom(() => drawAnswer(views[i], answer, !answer.done)); }); };
    try { await answerOne(answer, history(before, i), sight, signal, changed); } catch (error) { answer.error = error.message; }
    answer.done = true;
    if (chat === current) keepBottom(() => drawAnswer(views[i], answer, false));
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
  files = []; $("input").value = ""; grow(); drawFiles();
  current.changed = Date.now();
  await store.save(current); await loadChats();
  await respond();
}
async function again(index) { if (running) return; current.turns.length = index; await respond(); }
function edit(index) {
  if (running) return;
  const turn = current.turns[index];
  current.turns.length = index; files = turn.files; $("input").value = turn.text;
  drawTalk(); drawFiles(); grow(); $("input").focus();
}

// Drawing

function keepBottom(action) {
  const box = $("talk"), low = box.scrollHeight - box.scrollTop - box.clientHeight < 90;
  action();
  if (low) box.scrollTop = box.scrollHeight;
}
function copyButton(text) {
  const button = el("button", { type: "button", className: "plain", onclick: async () => { await navigator.clipboard.writeText(text()); button.textContent = t("copied"); setTimeout(() => { button.textContent = t("copy"); }, 1200); } }, t("copy"));
  return button;
}
// HTML and SVG from a model can be tried out in a frame that has no access to this page, its keys or its chats.
setCodeBlock((language, code, closed) => {
  const body = el("pre", {}, el("code", {}, code)), box = el("div", { className: "block" }), right = el("span", {}, copyButton(() => code));
  if (closed && (language === "html" || language === "svg")) {
    const button = el("button", { type: "button", className: "plain", onclick: () => {
      const frame = box.querySelector("iframe");
      if (frame) frame.replaceWith(body); else body.replaceWith(el("iframe", { sandbox: "allow-scripts", srcdoc: code, title: t("run") }));
      button.textContent = t(frame ? "run" : "code");
    } }, t("run"));
    right.prepend(button);
  }
  box.append(el("header", {}, language || t("code"), right), body);
  return box;
});

function drawAnswer(view, answer, live) {
  const parts = [];
  parts.push(el("header", {}, el("b", {}, answer.name || t("auto")), el("small", {}, answer.service || ""), live && !answer.text ? el("span", { className: "pulse", role: "status", ariaLabel: t("thinking") }) : null));
  if (answer.thought) {
    const open = view.querySelector("details")?.open || false;
    parts.push(el("details", { open }, el("summary", {}, t(live && !answer.text ? "thinking" : "thought")), el("div", {}, answer.thought.slice(-20_000))));
  }
  parts.push(el("div", { className: "text" }, markdown(answer.text)));
  if (answer.error) parts.push(el("p", { className: "bad", style: "white-space:pre-wrap" }, answer.error));
  if (answer.reason === "length") parts.push(el("p", { className: "soft" }, t("cutOff")));
  if (!live) {
    const facts = [answer.seconds && `${answer.seconds.toFixed(1)} s`, answer.stopped && t("stopped")].filter(Boolean).join(" · ");
    parts.push(el("div", { className: "under" }, copyButton(() => answer.text), el("button", { type: "button", className: "plain", onclick: () => again(current.turns.findIndex((x) => x.answers?.includes(answer))) }, t("again")), facts,
      answer.skipped.length ? el("span", { title: answer.skipped.join("\n") }, ` · ${answer.skipped.length} ${t("busy")}`) : null));
  }
  view.replaceChildren(...parts);
}

function drawTalk() {
  if (!current) {
    $("talk").replaceChildren(el("div", { className: "welcome" }, el("h1", {}, t("hello")), el("p", { className: "soft" }, Object.values(settings.keys).some(Boolean) ? "" : t("start")),
      el("div", { className: "cards" }, examples().map((x) => el("button", { type: "button", onclick: () => send(x) }, x))), el("button", { type: "button", className: "link", onclick: servicesDialog }, t("addKeys"))));
    return;
  }
  $("talk").replaceChildren(...current.turns.map((turn, index) => {
    if (turn.role === "user") return el("div", { className: "turn user" }, turn.files.map((f) => f.kind === "image" ? el("img", { src: f.data, alt: f.name }) : el("span", { className: "file" }, f.name)), turn.text ? el("div", { className: "bubble" }, turn.text) : null,
      el("div", { className: "under" }, copyButton(() => turn.text), el("button", { type: "button", className: "plain", onclick: () => edit(index) }, t("edit"))));
    const box = el("div", { className: turn.answers.length > 1 ? "turn many" : "turn", style: `--n:${turn.answers.length}` });
    for (const answer of turn.answers) { const view = el("article", { className: "answer" }); drawAnswer(view, answer, Boolean(running) && !answer.done && index === current.turns.length - 1); box.append(view); }
    return box;
  }));
  $("talk").scrollTop = $("talk").scrollHeight;
}
function drawSend() { $("send").textContent = t(running ? "stop" : "send"); }
function drawFiles() { $("files").replaceChildren(...files.map((f, i) => el("span", { className: "file" }, f.kind === "image" ? el("img", { src: f.data, alt: "" }) : null, f.name, el("button", { type: "button", className: "plain", ariaLabel: t("remove"), onclick: () => { files.splice(i, 1); drawFiles(); } }, "✕")))); }
function drawPicks() {
  const set = (picks) => { saveSettings({ picks }); drawPicks(); };
  settings.picks = settings.picks.map((p) => (p === "auto" || modelOf(p) || !listed.has(p.split("::")[0]) ? p : "auto"));
  $("picks").replaceChildren(...settings.picks.map((p, i) => {
    const m = modelOf(p);
    return el("span", { className: "pick" }, el("button", { type: "button", onclick: () => modelDialog((next) => set(settings.picks.with(i, next))) }, p === "auto" ? t("auto") : m?.name || p.split("::")[1], el("small", {}, p === "auto" ? t("autoText") : service(p.split("::")[0])?.name || "")),
      settings.picks.length > 1 ? el("button", { type: "button", className: "plain", ariaLabel: t("removeModel"), onclick: () => set(settings.picks.toSpliced(i, 1)) }, "✕") : null);
  }), settings.picks.length < MOST_PICKS ? el("button", { type: "button", id: "add", onclick: () => modelDialog((next) => set([...settings.picks, next])) }, settings.picks.length > 1 ? `+ ${t("addModel")}` : `+ ${t("compare")}`) : "");
}
async function loadChats() {
  all = await store.all();
  $("chats").replaceChildren(...all.map((c) => el("div", { className: c.id === current?.id ? "now" : "" }, el("button", { type: "button", title: c.title, onclick: () => show(c) }, c.title),
    el("button", { type: "button", ariaLabel: `${t("remove")}: ${c.title}`, onclick: () => ask(t("removeAsk"), c.title, t("remove"), async () => { removed.add(c.id); await store.remove(c.id); if (c.id === current?.id) show(null); else loadChats(); }) }, "✕"))));
}
function show(chat) { running?.abort(); running = null; current = chat; document.body.classList.remove("open"); drawTalk(); drawSend(); loadChats(); $("input").focus(); }

// Dialogs

const closeButton = () => el("div", { className: "row end" }, el("button", { type: "button", onclick: () => $("dialog").close() }, t("close")));
function dialog(...content) { $("dialog").replaceChildren(...content.flat()); if (!$("dialog").open) $("dialog").showModal(); }
function ask(title, text, label, action) { dialog(el("h2", {}, title), el("p", { className: "soft" }, text), el("div", { className: "row end" }, el("button", { type: "button", onclick: () => $("dialog").close() }, t("cancel")), el("button", { type: "button", className: "main", onclick: () => { $("dialog").close(); action(); } }, label))); }

function modelDialog(choose) {
  const box = el("div", { className: "models" }), find = el("input", { id: "find", type: "search", placeholder: t("find"), ariaLabel: t("find") });
  const row = (value, name, note) => el("button", { type: "button", onclick: () => { $("dialog").close(); choose(value); } }, el("b", {}, name), el("small", {}, note));
  const draw = () => {
    const wanted = find.value.toLowerCase(), found = usableModels().filter((m) => `${m.name} ${m.id} ${service(m.provider).name}`.toLowerCase().includes(wanted));
    box.replaceChildren(...(wanted ? [] : [row("auto", t("auto"), t("autoText"))]), ...found.map((m) => row(pickOf(m), m.name, `${m.sees ? `${t("sees")} · ` : ""}${service(m.provider).name}`)));
  };
  find.addEventListener("input", draw); draw();
  dialog(find, box, el("div", { className: "row" }, el("button", { type: "button", className: "link", onclick: servicesDialog }, t("addKeys"))), closeButton());
  find.focus();
}

function servicesDialog() {
  const card = (s) => {
    const state = el("small", { className: "soft" }), input = el("input", { type: "password", placeholder: t("paste"), ariaLabel: `${s.name} key`, autocomplete: "off", value: settings.keys[s.id] || "" });
    const tell = () => { const n = models.get(s.id)?.length; state.className = problems.has(s.id) ? "bad" : "soft"; state.textContent = problems.get(s.id) || (n && (s.keyless || settings.keys[s.id]) ? `✓ ${n} ${t("works")}` : ""); };
    input.addEventListener("change", async () => {
      saveSettings({ keys: { ...settings.keys, [s.id]: input.value.trim() } }); models.delete(s.id); problems.delete(s.id);
      if (input.value.trim()) { state.className = "soft"; state.textContent = t("checking"); await loadModels(s); }
      tell(); drawPicks(); if (!current) drawTalk();
    });
    tell();
    return el("section", { className: "service" }, el("header", {}, el("b", {}, s.name), state), el("p", { className: "soft" }, pick(s.limit)),
      s.keyless ? el("p", {}, `✓ ${t("noKeyNeeded")}`) : el("div", { className: "row" }, el("a", { href: s.keyPage, target: "_blank", rel: "noopener noreferrer" }, t("getKey")), input));
  };
  const base = el("input", { placeholder: t("address"), ariaLabel: t("address"), value: settings.custom?.base || "" }), key = el("input", { type: "password", placeholder: t("optionalKey"), ariaLabel: t("optionalKey"), value: settings.custom?.key || "", autocomplete: "off" }), state = el("small", { className: "soft" });
  const saveCustom = async () => {
    const address = base.value.trim().replace(/\/+$/, "");
    models.delete("custom"); problems.delete("custom"); saveSettings({ custom: address ? { base: address, key: key.value.trim() } : null });
    if (address) { state.textContent = t("checking"); await loadModels(custom()); state.className = problems.has("custom") ? "bad" : "soft"; state.textContent = problems.get("custom") || `✓ ${models.get("custom").length} ${t("works")}`; } else state.textContent = "";
    drawPicks();
  };
  dialog(el("h2", {}, t("services")), el("p", { className: "soft" }, t("servicesText")), [...providers].sort((a, b) => Boolean(b.keyless) - Boolean(a.keyless)).map(card),
    el("section", { className: "service" }, el("header", {}, el("b", {}, t("custom")), state), el("p", { className: "soft" }, t("customText")), el("div", { className: "row" }, base, key, el("button", { type: "button", onclick: saveCustom }, t("save")))), closeButton());
}

function saveFile(name, type, text) { const a = el("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); }
function settingsDialog() {
  const choice = (name, options) => el("select", { ariaLabel: t(name), onchange: (e) => { saveSettings({ [name === "look" ? "theme" : "language"]: e.target.value }); start(); settingsDialog(); } }, options.map(([value, label]) => el("option", { value, selected: value === settings[name === "look" ? "theme" : "language"] }, label)));
  const message = el("p", { className: "bad" });
  const load = el("input", { type: "file", accept: ".json", hidden: true, onchange: async () => {
    try {
      const data = JSON.parse(await load.files[0].text());
      if (data.nokey !== 1 || !Array.isArray(data.chats) || !data.chats.every((c) => c.id && Array.isArray(c.turns))) throw new Error();
      for (const c of data.chats) await store.save(c);
      await loadChats(); $("dialog").close();
    } catch { message.textContent = t("notBackup"); }
  } });
  dialog(el("h2", {}, t("settings")), el("h3", {}, t("system")), el("textarea", { rows: 3, placeholder: t("systemHint"), value: settings.system, ariaLabel: t("system"), onchange: (e) => saveSettings({ system: e.target.value.trim() }) }),
    el("div", { className: "row" }, el("span", {}, t("look")), choice("look", [["", t("likeSystem")], ["light", t("light")], ["dark", t("dark")]]), el("span", {}, t("language")), choice("language", [["", t("likeSystem")], ["en", "English"], ["zh", "中文"]])),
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
      if (file.size > TEXT_LIMIT) { note(`${file.name} ${t("tooBig")} ${TEXT_LIMIT / 1000} KB`, true); continue; }
      files.push({ kind: "text", name: file.name, data: new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()) });
    } catch { note(`${file.name} ${t("notText")}`, true); }
  }
  drawFiles();
}

// Start

function note(text, bad = false) { $("notice").textContent = text; $("notice").className = bad ? "bad" : ""; }
function grow() { $("input").style.height = "auto"; $("input").style.height = `${$("input").scrollHeight}px`; }
function start() {
  document.documentElement.lang = languageCode();
  document.documentElement.classList.toggle("dark", settings.theme ? settings.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
  $("new").textContent = `+ ${t("newChat")}`; $("services").textContent = t("services"); $("settings").textContent = t("settings"); $("menu").ariaLabel = t("menu");
  $("attach").textContent = "＋"; $("attach").title = $("attach").ariaLabel = t("attach"); $("input").placeholder = $("input").ariaLabel = t("message");
  note(t("privacy")); drawPicks(); drawTalk(); drawSend(); loadChats();
}
$("new").onclick = () => show(null); $("services").onclick = servicesDialog; $("settings").onclick = settingsDialog;
$("menu").onclick = () => document.body.classList.toggle("open"); $("shade").onclick = () => document.body.classList.remove("open");
$("write").onsubmit = (e) => { e.preventDefault(); if (running) running.abort(); else send($("input").value); };
$("input").oninput = grow;
$("input").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send($("input").value); } };
$("input").onpaste = (e) => { if (e.clipboardData.files.length) { e.preventDefault(); take(e.clipboardData.files); } };
$("attach").onclick = () => $("file").click(); $("file").onchange = async () => { await take($("file").files); $("file").value = ""; };
addEventListener("dragover", (e) => e.preventDefault()); addEventListener("drop", (e) => { e.preventDefault(); take(e.dataTransfer.files); });
start(); $("input").focus();
for (const s of usable()) loadModels(s);
