// Formulas: TeX in, MathML out, which browsers draw themselves. The work is done by Temml, https://temml.org, MIT.
import temml from "temml";

const drawn = new Map(), MOST_KEPT = 300; // an answer is drawn anew for every piece that arrives
// Returns null when it is not valid TeX, for example because the rest has not arrived yet.
export function formula(tex, display) {
  const key = `${display}${tex}`;
  if (!drawn.has(key)) {
    const box = document.createElement(display ? "div" : "span"); box.className = "formula";
    try { temml.render(tex.trim(), box, { displayMode: display, throwOnError: true, trust: false }); } catch { return null; }
    if (drawn.size >= MOST_KEPT) drawn.delete(drawn.keys().next().value);
    drawn.set(key, box);
  }
  return drawn.get(key).cloneNode(true);
}
