// Chats live in IndexedDB (they may hold pictures), settings and keys in localStorage. Both stay in this browser.
let database;
function open() {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("nokey", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("chats", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function run(mode, action) {
  const store = (await open()).transaction("chats", mode).objectStore("chats"), request = action(store);
  return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
}
export const chats = {
  all: async () => (await run("readonly", (s) => s.getAll())).sort((a, b) => b.changed - a.changed),
  save: (chat) => run("readwrite", (s) => s.put(chat)),
  remove: (id) => run("readwrite", (s) => s.delete(id)),
};
const defaults = { keys: {}, custom: null, picks: ["auto"], system: "", theme: "", language: "" };
export const settings = { ...defaults, ...JSON.parse(localStorage.nokey || "{}") };
export function saveSettings(change) { Object.assign(settings, change); localStorage.nokey = JSON.stringify(settings); }
