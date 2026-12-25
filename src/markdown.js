// Markdown to page elements. Text from a model never becomes HTML: every piece goes in as text.
import { formula } from "./formula.js";

function make(tag, ...children) { const e = document.createElement(tag); e.append(...children); return e; }

// A formula in the line: $$x$$, \[x\], \(x\) or $x$. A single $ counts only when it touches the formula and no letter or digit follows, so "$5 and $10" stays money.
const TEX = /(?<!\\)\$\$([^$]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$\w])\$(?![\s$])((?:\\.|[^$\\\n`])*?)(?<!\s)\$(?![\w$])/;
// A bare address ends where Chinese text begins.
const INLINE = new RegExp(/(`+)([\s\S]*?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([^_]+?)__|\*([^*\s][^*]*?)\*|~~([\s\S]+?)~~|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()　-〿一-鿿＀-￯]+[^\s<>().,;:!?'"　-〿一-鿿＀-￯])/.source + `|${TEX.source}`, "g");

export function inline(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[2] !== undefined) out.push(make("code", m[2].replace(/^ (.*) $/, "$1")));
    else if (m[3] ?? m[4]) out.push(make("strong", ...inline(m[3] ?? m[4])));
    else if (m[5]) out.push(make("em", ...inline(m[5])));
    else if (m[6]) out.push(make("del", ...inline(m[6])));
    else if (m[10] ?? m[11] ?? m[12] ?? m[13]) out.push(formula(m[10] ?? m[11] ?? m[12] ?? m[13], Boolean(m[10] ?? m[11])) ?? m[0]);
    else { const a = make("a", ...(m[7] ? inline(m[7]) : [m[9]])); a.href = m[8] || m[9]; a.target = "_blank"; a.rel = "noopener noreferrer"; out.push(a); }
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replaceAll("\\|", "|"));
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;

function list(lines) {
  const first = lines[0].match(ITEM), ordered = /\d/.test(first[2]), root = make(ordered ? "ol" : "ul"), depth = first[1].length;
  if (ordered) root.start = parseInt(first[2]);
  let item = null;
  for (const line of lines) {
    const m = line.match(ITEM);
    if (m && m[1].length <= depth + 1) item = [m[3]], root.append(Object.assign(make("li"), { source: item }));
    else item.push(line.slice(Math.min(line.length - line.trimStart().length, depth + 2)));
  }
  for (const li of root.children) {
    const blocks = markdown(li.source.join("\n"));
    const only = blocks[0]?.tagName === "P" ? [...blocks[0].childNodes] : blocks.slice(0, 1);
    li.append(...only, ...blocks.slice(1));
  }
  return root;
}

// A formula on lines of its own. Returns [element, number of lines] or null.
const DISPLAY = /^\s*(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|(\\begin\{([a-z]+\*?)\}[\s\S]+?\\end\{\4\}))[ \t]*([.,;:。，；：]?)[ \t]*(?=\n|$)/, BEGINS = /^\s*(\$\$|\\\[|\\begin\{)/, LONGEST = 80;
function display(lines, i) {
  const m = BEGINS.test(lines[i]) && lines.slice(i, i + LONGEST).join("\n").match(DISPLAY), box = m && formula(m[1] ?? m[2] ?? m[3], true);
  if (!box) return null;
  if (m[5]) box.append(m[5]);
  return [box, m[0].split("\n").length];
}

// `onCode(language, code, closed)` makes the element of a code block.
let codeBlock = (language, code) => make("pre", make("code", code));
export function setCodeBlock(maker) { codeBlock = maker; }

export function markdown(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n"), out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = line.match(/^\s*(```+|~~~+)\s*([\w+#.-]*)/);
    if (fence) {
      const code = [], indent = line.length - line.trimStart().length;
      i++;
      while (i < lines.length && !(lines[i].trim().startsWith(fence[1]) && !lines[i].trim().replaceAll(fence[1][0], ""))) code.push(lines[i++].replace(new RegExp(`^\\s{0,${indent}}`), ""));
      out.push(codeBlock(fence[2].toLowerCase(), code.join("\n"), i < lines.length));
      i++;
      continue;
    }
    const shown = display(lines, i);
    if (shown) { out.push(shown[0]); i += shown[1]; continue; }
    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (heading) { out.push(make(`h${Math.min(heading[1].length + 1, 6)}`, ...inline(heading[2]))); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push(make("hr")); i++; continue; }
    if (/^\s*>/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      out.push(make("blockquote", ...markdown(quote.join("\n"))));
      continue;
    }
    if (line.includes("|") && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || "") && lines[i + 1].includes("-")) {
      const head = cells(line), body = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|")) body.push(cells(lines[i++]));
      const table = make("table", make("thead", make("tr", ...head.map((c) => make("th", ...inline(c))))), make("tbody", ...body.map((r) => make("tr", ...head.map((_, k) => make("td", ...inline(r[k] || "")))))));
      const box = make("div", table); box.className = "table"; out.push(box);
      continue;
    }
    if (ITEM.test(line)) {
      const items = [];
      while (i < lines.length && (ITEM.test(lines[i]) || /^\s{2,}\S/.test(lines[i]) || (!lines[i].trim() && /^(\s{2,}\S|\s*([-*+]|\d+[.)])\s)/.test(lines[i + 1] || "")))) items.push(lines[i++]);
      out.push(list(items));
      continue;
    }
    const paragraph = [];
    while (i < lines.length && lines[i].trim() && !/^\s*(```|~~~|>|#{1,6}\s)/.test(lines[i]) && !(paragraph.length && (ITEM.test(lines[i]) || display(lines, i)))) paragraph.push(lines[i++]);
    const p = make("p");
    paragraph.forEach((part, k) => { if (k) p.append(make("br")); p.append(...inline(part.trim())); });
    out.push(p);
  }
  return out;
}
