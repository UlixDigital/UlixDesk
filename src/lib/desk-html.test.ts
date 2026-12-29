import { describe, expect, it } from "vitest";
import { deskHtmlToText, plainTextToDeskHtml, sanitizeDeskHtml } from "@/lib/desk-html";

describe("desk HTML sanitizer", () => {
  it("keeps allowed formatting", () => {
    const html = sanitizeDeskHtml(
      "<h2>Title</h2><p>Hello <strong>team</strong> and <em>you</em></p><ul><li>One</li></ul><blockquote>Quote</blockquote><pre><code>const x = 1</code></pre>",
    );
    expect(html).toContain("<h2>Title</h2>");
    expect(html).toContain("<strong>team</strong>");
    expect(html).toContain("<em>you</em>");
    expect(html).toContain("<ul><li>One</li></ul>");
    expect(html).toContain("<blockquote>Quote</blockquote>");
    expect(html).toContain("<pre><code>const x = 1</code></pre>");
  });

  it("strips XSS payloads, handlers, and unsafe URLs", () => {
    const dirty = [
      `<p>Safe</p><script>alert(1)</script>`,
      `<img src=x onerror="alert(1)">`,
      `<a href="javascript:alert(1)">bad</a>`,
      `<a href="https://ulix.example" onclick="alert(1)">ok</a>`,
      `<iframe src="https://evil.example"></iframe>`,
      `<p style="background:url(javascript:alert(1))">styled</p>`,
      `<svg onload="alert(1)"></svg>`,
    ].join("");
    const clean = sanitizeDeskHtml(dirty);
    expect(clean).toContain("<p>Safe</p>");
    expect(clean).not.toContain("script");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("iframe");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("style=");
    expect(clean).not.toContain("<img");
    expect(clean).not.toContain("<svg");
    expect(clean).toContain('href="https://ulix.example"');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain('target="_blank"');
    expect(deskHtmlToText(clean)).toContain("Safe");
  });

  it("turns plain text into escaped paragraphs", () => {
    expect(plainTextToDeskHtml("Line <one>\n\nLine two")).toBe("<p>Line &lt;one&gt;</p><p>Line two</p>");
  });
});
