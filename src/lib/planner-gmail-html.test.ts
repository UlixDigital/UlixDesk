import { describe, expect, it } from "vitest";
import { gmailHtmlToPlainText, gmailPlainTextToHtml, sanitizeEmailHtml, sanitizeGmailBody } from "@/lib/planner-gmail-html";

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

describe("gmail body to card description", () => {
  const convert = (html: string) => gmailHtmlToPlainText(sanitizeGmailBody({ html }));

  it("keeps paragraphs, line breaks, lists, and link targets", () => {
    const text = convert(
      [
        "<h2>Launch</h2>",
        "<p>Hi Amy,<br>Two   spaced words\n      wrapped in source.</p>",
        "<ul>\n  <li>First</li>\n  <li>Second</li>\n</ul>",
        "<div>Thanks</div>\n<div>Ada</div>",
        '<p>See <a href="https://ulix.example/a?x=1&amp;y=2">the brief</a> or <a href="mailto:ada@ulix.test">ada@ulix.test</a>.</p>',
        '<p><a href="https://track.example/pixel"><img src="x"></a></p>',
      ].join("\n"),
    );
    expect(text).toBe(
      [
        "Launch",
        "",
        "Hi Amy,",
        "Two   spaced words wrapped in source.",
        "",
        "- First",
        "- Second",
        "",
        "Thanks",
        "Ada",
        "",
        "See the brief (https://ulix.example/a?x=1&y=2) or ada@ulix.test.",
      ].join("\n"),
    );
  });

  it("round-trips a plain-text email and returns text for escaped markup", () => {
    const plain = "Hello <team> & friends,\n\n  indented line\nnext line\n\n\n\nBye";
    expect(convert(gmailPlainTextToHtml(plain))).toBe("Hello <team> & friends,\n\n  indented line\nnext line\n\nBye");
    expect(convert("<p>&nbsp;</p><p>It&rsquo;s here &mdash; now&zwnj;</p><p> </p>")).toBe("It’s here — now");
  });
});
