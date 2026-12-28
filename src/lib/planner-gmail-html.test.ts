import { describe, expect, it } from "vitest";
import { gmailPlainTextToHtml, sanitizeEmailHtml, sanitizeGmailBody } from "@/lib/planner-gmail-html";

describe("gmail body sanitizer", () => {
  it("keeps readable formatting and forces safe link attributes", () => {
    const clean = sanitizeEmailHtml(
      '<h2>Hello</h2><p>See <a href="https://ulix.example/checklist">the checklist</a></p><ul><li>One</li></ul>',
    );
    expect(clean).toContain("<h2>Hello</h2>");
    expect(clean).toContain("<ul><li>One</li></ul>");
    expect(clean).toContain('href="https://ulix.example/checklist"');
    expect(clean).toContain('target="_blank"');
    expect(clean).toContain('rel="noopener noreferrer"');
  });

  it("removes scripts, event handlers, and javascript URLs", () => {
    const dirty = [
      "<p>Safe copy</p>",
      "<script>alert(1)</script>",
      '<img src="x" onerror="alert(1)">',
      '<svg onload="alert(1)"><script>alert(2)</script></svg>',
      '<a href="javascript:alert(1)">bad</a>',
      '<a href="java&#115;cript:alert(1)">encoded</a>',
      '<a href="https://ulix.example" onclick="alert(1)" onload="alert(2)">ok</a>',
      '<iframe src="https://evil.example"></iframe>',
      '<p style="background:url(javascript:alert(1))">styled</p>',
    ].join("");
    const clean = sanitizeGmailBody({ html: dirty, text: "fallback" });
    expect(clean).toContain("<p>Safe copy</p>");
    expect(clean).toContain('href="https://ulix.example"');
    expect(clean).toContain('target="_blank"');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain("bad");
    expect(clean).not.toMatch(/<a[^>]*>bad<\/a>/);
    expect(clean.toLowerCase()).not.toContain("<script");
    expect(clean.toLowerCase()).not.toContain("onerror");
    expect(clean.toLowerCase()).not.toContain("onload");
    expect(clean.toLowerCase()).not.toContain("onclick");
    expect(clean.toLowerCase()).not.toContain("javascript:");
    expect(clean.toLowerCase()).not.toContain("<img");
    expect(clean.toLowerCase()).not.toContain("<svg");
    expect(clean.toLowerCase()).not.toContain("<iframe");
    expect(clean).not.toContain("style=");
    expect(clean).not.toContain("fallback");
  });

  it("falls back to escaped plain text when HTML has no safe content", () => {
    const clean = sanitizeGmailBody({
      html: '<script>alert(1)</script><img src=x onerror="alert(1)">',
      text: "Hello <script> & friends",
    });
    expect(clean).toBe("<p>Hello &lt;script&gt; &amp; friends</p>");
    expect(gmailPlainTextToHtml("Line one\nLine two\n\nNext")).toBe("<p>Line one<br>Line two</p><p>Next</p>");
  });
});
