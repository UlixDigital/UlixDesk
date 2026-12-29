/** Allowlisted HTML sanitizer for Desk ticket details. Runs on save and render. */

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "h1",
  "h2",
  "h3",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "ul",
  "ol",
  "li",
  "a",
  "code",
  "pre",
  "blockquote",
]);

const VOID_TAGS = new Set(["br"]);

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
]);

const SAFE_HREF = /^(https?:|mailto:)/i;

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
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

function normalizeHref(raw: string) {
  const decoded = decodeEntities(raw).trim().replace(/[\u0000-\u001F\u007F]/g, "");
  const compact = decoded.replace(/\s+/g, "");
  if (!SAFE_HREF.test(compact)) return null;
  try {
    const url = new URL(compact);
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:") {
      return compact;
    }
  } catch {
    if (/^mailto:[^\s]+@[^\s]+$/i.test(compact)) return compact;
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

/** Strip unsafe markup and keep only the Desk formatting allowlist. */
export function sanitizeDeskHtml(input: string | null | undefined) {
  if (!input) return "";
  const html = String(input);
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
      if (!closing && !selfClosing) i = skipUntilClose(html, i, tag);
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
      continue;
    }

    if (tag === "a") {
      const href = normalizeHref(parseAttributes(attrSource).href ?? "");
      if (!href) {
        openStack.push("a");
        out += "<a>";
        continue;
      }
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

/** Plain-text excerpt derived from sanitized details HTML. */
export function deskHtmlToText(html: string | null | undefined) {
  const sanitized = sanitizeDeskHtml(html);
  return decodeEntities(
    sanitized
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|h1|h2|h3|li|blockquote|pre)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  );
}

export function isSafeHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Older plain-text descriptions are shown as paragraphs in the rich-text editor. */
export function plainTextToDeskHtml(text: string | null | undefined) {
  if (!text) return "";
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, "<br>")}</p>`)
    .join("");
}
