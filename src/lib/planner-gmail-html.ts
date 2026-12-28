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

function decodeEntities(value: string) {
  return value
    .replace(/&nbsp;/gi, " ")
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
