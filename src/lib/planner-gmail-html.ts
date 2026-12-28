/** Allowlisted HTML sanitizer for Gmail bodies shown inside Planner. */

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "div",
  "span",
  "h1",
  "h2",
  "h3",
  "h4",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "ul",
  "ol",
  "li",
  "a",
  "code",
  "pre",
  "blockquote",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "hr",
]);

const VOID_TAGS = new Set(["br", "hr"]);

const VOID_DROPPED = new Set(["img", "image", "source", "track", "input", "meta", "link", "base", "embed"]);

const DROP_WITH_CONTENT = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "noscript",
  "svg",
  "math",
  "link",
  "meta",
  "base",
  "form",
  "textarea",
  "template",
  "frame",
  "frameset",
  "applet",
  "img",
  "image",
  "video",
  "audio",
  "source",
  "track",
  "canvas",
  "button",
  "input",
  "select",
  "option",
]);

const SAFE_HREF = /^(https?:|mailto:)/i;
const EMAIL_BODY_MAX = 200_000;

function escapeText(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const NAMED_PUNCTUATION: Record<string, string> = {
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  zwnj: "",
  zwj: "",
};

function decodeEntities(value: string) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&([a-z]+);/gi, (entity, name: string) => NAMED_PUNCTUATION[name] ?? entity)
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    });
}

function normalizeHref(raw: string) {
  const decoded = decodeEntities(raw)
    .trim()
    .replace(/[\u0000-\u001F\u007F\s]+/g, "");
  if (!decoded || !SAFE_HREF.test(decoded)) return null;
  try {
    const url = new URL(decoded);
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:") return decoded;
  } catch {
    if (/^mailto:[^\s<>]+$/i.test(decoded)) return decoded;
  }
  return null;
}

function parseAttributes(source: string) {
  const attrs: Record<string, string> = {};
  const pattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) {
    const name = match[1]?.toLowerCase() ?? "";
    if (!name || name.startsWith("on")) continue;
    attrs[name] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return attrs;
}

function skipUntilClose(html: string, start: number, tag: string) {
  const close = new RegExp(`</${tag}\\s*>`, "i");
  const slice = html.slice(start);
  const found = close.exec(slice);
  if (!found) return html.length;
  return start + found.index + found[0].length;
}

/** Strip scripts, event handlers, and unsafe URLs. External links open in a new tab. */
export function sanitizeEmailHtml(input: string | null | undefined) {
  if (!input) return "";
  const html = String(input).slice(0, EMAIL_BODY_MAX);
  let i = 0;
  let out = "";
  const openStack: string[] = [];

  while (i < html.length) {
    const next = html.indexOf("<", i);
    if (next === -1) {
      out += escapeText(decodeEntities(html.slice(i)));
      break;
    }
    if (next > i) out += escapeText(decodeEntities(html.slice(i, next)));

    if (html.startsWith("<!--", next)) {
      const end = html.indexOf("-->", next + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }

    const tagEnd = html.indexOf(">", next + 1);
    if (tagEnd === -1) {
      out += escapeText(decodeEntities(html.slice(next)));
      break;
    }

    const raw = html.slice(next + 1, tagEnd).trim();
    i = tagEnd + 1;
    if (!raw) continue;

    const closing = raw.startsWith("/");
    const body = closing ? raw.slice(1).trim() : raw;
    const selfClosing = !closing && /\/\s*$/.test(body);
    const nameMatch = /^([a-zA-Z][a-zA-Z0-9:-]*)/.exec(body);
    if (!nameMatch) continue;
    const tag = nameMatch[1].toLowerCase();
    const attrSource = body.slice(nameMatch[1].length).replace(/\/\s*$/, "");

    if (DROP_WITH_CONTENT.has(tag)) {
      if (!closing && !selfClosing && !VOID_DROPPED.has(tag)) i = skipUntilClose(html, i, tag);
      continue;
    }

    if (!ALLOWED_TAGS.has(tag)) continue;

    if (closing) {
      const last = openStack.lastIndexOf(tag);
      if (last === -1) continue;
      while (openStack.length > last) {
        const open = openStack.pop();
        if (open) out += `</${open}>`;
      }
      continue;
    }

    if (VOID_TAGS.has(tag) || selfClosing) {
      if (tag === "br") out += "<br>";
      if (tag === "hr") out += "<hr>";
      continue;
    }

    if (tag === "a") {
      const href = normalizeHref(parseAttributes(attrSource).href ?? "");
      if (!href) continue;
      openStack.push("a");
      out += `<a href="${escapeText(href)}" rel="noopener noreferrer" target="_blank">`;
      continue;
    }

    openStack.push(tag);
    out += `<${tag}>`;
  }

  while (openStack.length) {
    const open = openStack.pop();
    if (open) out += `</${open}>`;
  }

  return out;
}

export function gmailPlainTextToHtml(text: string) {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return "";
  return normalized
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.split("\n").map((line) => escapeText(line)).join("<br>")}</p>`)
    .join("");
}

/** Prefer sanitized HTML. Fall back to escaped plain text when the HTML is empty after cleaning. */
export function sanitizeGmailBody(input: { html?: string | null; text?: string | null }) {
  const html = (input.html ?? "").trim();
  const fromHtml = html ? sanitizeEmailHtml(html) : "";
  if (fromHtml.trim()) return fromHtml;
  const text = (input.text ?? "").trim();
  if (!text) return "";
  return sanitizeEmailHtml(gmailPlainTextToHtml(text));
}

const PARAGRAPH_TAGS = new Set(["p", "h1", "h2", "h3", "h4", "ul", "ol", "table", "blockquote", "pre", "hr"]);
const LINE_TAGS = new Set(["div", "li", "tr"]);
/** Marks a source-formatting newline: a space mid-line, nothing at either end of a line. */
const SOFT_BREAK = "\u0001";

function unescapeSanitized(value: string) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

function linkSuffix(href: string, label: string) {
  const target = href.replace(/^mailto:/i, "").replace(/\/$/, "");
  if (!label.trim() || label.includes(target)) return "";
  return ` (${href.replace(/^mailto:/i, "")})`;
}

/**
 * Readable plain text with paragraph and line breaks.
 * Expects the output of `sanitizeGmailBody`; the result is text, not markup.
 */
export function gmailHtmlToPlainText(sanitizedHtml: string) {
  let out = "";
  let breaks = 0;
  let bullet = false;
  let preDepth = 0;
  let link: { href: string; start: number } | null = null;

  for (const token of sanitizedHtml.split(/(<[^>]*>)/)) {
    if (!token) continue;
    if (!token.startsWith("<")) {
      let text = unescapeSanitized(token).replace(/[\u00AD\u034F\u200B-\u200D\uFEFF]/g, "");
      if (!preDepth) text = text.replace(/[ \t\f\r]*\n\s*/g, SOFT_BREAK);
      const blank = !text.replaceAll(SOFT_BREAK, "").trim();
      if (blank && (breaks || bullet || !out)) continue;
      if (out) out += "\n".repeat(breaks);
      if (bullet) out += "- ";
      breaks = 0;
      bullet = false;
      out += text;
      continue;
    }

    const closing = token.startsWith("</");
    const tag = /^<\/?([a-z0-9]+)/.exec(token)?.[1] ?? "";
    if (tag === "br") {
      breaks = Math.min(2, breaks + 1);
    } else if (PARAGRAPH_TAGS.has(tag)) {
      breaks = 2;
    } else if (LINE_TAGS.has(tag)) {
      breaks = Math.max(breaks, 1);
    } else if ((tag === "td" || tag === "th") && closing) {
      out += SOFT_BREAK;
    }
    if (tag === "li") bullet = !closing;
    if (tag === "pre") preDepth += closing ? -1 : 1;
    if (tag !== "a") continue;
    if (!closing) {
      link = { href: unescapeSanitized(/href="([^"]*)"/.exec(token)?.[1] ?? ""), start: out.length };
    } else if (link) {
      out += linkSuffix(link.href, out.slice(link.start));
      link = null;
    }
  }

  return out
    .split("\n")
    .map((line) =>
      line
        .replace(/^[\u0001 ]*\u0001[\u0001 ]*|[\u0001 ]*\u0001[\u0001 ]*$/g, "")
        .replace(/ *\u0001[\u0001 ]*/g, " ")
        .trimEnd(),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
