// Chats live in IndexedDB (they may hold pictures), settings in localStorage. Both stay in this browser.
// When the browser refuses to store something, it is kept in memory and `trouble` is called once.
let database, trouble = () => {};
export function onTrouble(action) { trouble = action; }
function refused(error) { console.warn(error); trouble(); trouble = () => {}; }

function open() {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("nokey", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("chats", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function run(mode, action) {
  const work = (await open()).transaction("chats", mode), request = action(work.objectStore("chats"));
  return new Promise((resolve, reject) => { work.oncomplete = () => resolve(request.result); work.onabort = work.onerror = () => reject(work.error || request.error); });
}
const unsaved = new Map();
export const chats = {
  async all() {
    const stored = await run("readonly", (s) => s.getAll()).catch((error) => { refused(error); return []; });
    return [...stored.filter((c) => !unsaved.has(c.id) && isChat(c)), ...unsaved.values()].sort((a, b) => b.changed - a.changed);
  },
  async save(chat) { try { await run("readwrite", (s) => s.put(chat)); unsaved.delete(chat.id); } catch (error) { unsaved.set(chat.id, chat); refused(error); } },
  async remove(id) { unsaved.delete(id); await run("readwrite", (s) => s.delete(id)).catch(refused); },
};

const text = (x) => typeof x === "string";
const isFile = (f) => text(f?.name) && text(f.data) && (f.kind === "text" || (f.kind === "image" && f.data.startsWith("data:image/")));
const isAnswer = (a) => text(a?.text) && text(a.thought) && text(a.pick) && Array.isArray(a.skipped) && a.skipped.every(text) && (a.steps === undefined || (Array.isArray(a.steps) && a.steps.every((s) => text(s?.name) && text(s.input) && text(s.result)))) && (a.lead === undefined || (Array.isArray(a.lead) && a.lead.every(text))) && (a.made === undefined || (Array.isArray(a.made) && a.made.every(isFile)));
const isTurn = (x) => (x?.role === "user" ? text(x.text) && Array.isArray(x.files) && x.files.every(isFile) : x?.role === "assistant" && Array.isArray(x.answers) && x.answers.length > 0 && x.answers.every(isAnswer));
// Whether something from a file or the database has the shape the page can draw.
export const isChat = (c) => text(c?.id) && text(c.title) && Number.isFinite(c.changed) && Array.isArray(c.turns) && c.turns.every(isTurn);

function readSettings() {
  let kept;
  try { kept = JSON.parse(localStorage.nokey); } catch { /* none yet, damaged, or not allowed */ }
  const { custom, picks, system, theme, language, tools } = kept || {};
  return {
    custom: text(custom?.base) ? { base: custom.base } : null, picks: Array.isArray(picks) && picks.length && picks.every(text) ? [...new Set(picks)].slice(0, 4) : ["auto"],
    system: text(system) ? system : "", theme: text(theme) ? theme : "", language: text(language) ? language : "", tools: tools !== false,
  };
}
export const settings = readSettings();
export function saveSettings(change) { Object.assign(settings, change); try { localStorage.nokey = JSON.stringify(settings); } catch (error) { refused(error); } }
