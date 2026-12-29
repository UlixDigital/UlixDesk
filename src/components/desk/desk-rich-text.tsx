"use client";

import { useEffect, useRef } from "react";
import { deskCopy } from "@/lib/desk-copy";
import { sanitizeDeskHtml } from "@/lib/desk-html";
import { ui } from "@/lib/ui";

const tools = [
  { command: "formatBlock", value: "h1", label: "H1" },
  { command: "formatBlock", value: "h2", label: "H2" },
  { command: "formatBlock", value: "h3", label: "H3" },
  { command: "bold", label: "Bold" },
  { command: "italic", label: "Italic" },
  { command: "insertUnorderedList", label: "Bullets" },
  { command: "insertOrderedList", label: "Numbers" },
  { command: "formatBlock", value: "blockquote", label: "Quote" },
  { command: "formatBlock", value: "pre", label: "Code" },
] as const;

export function DeskRichTextEditor({
  value,
  onChange,
  label = deskCopy.detailsLabel,
}: {
  value: string;
  onChange: (html: string) => void;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    if (document.activeElement === ref.current) return;
    if (ref.current.innerHTML !== value) ref.current.innerHTML = value;
  }, [value]);

  function emit(sanitize: boolean) {
    const html = ref.current?.innerHTML ?? "";
    onChange(sanitize ? sanitizeDeskHtml(html) : html);
  }

  function run(command: string, arg?: string) {
    ref.current?.focus();
    document.execCommand(command, false, arg);
    emit(true);
  }

  function addLink() {
    const href = window.prompt("Link URL (https, http, or mailto)");
    if (!href) return;
    run("createLink", href);
  }

  return (
    <div className="rounded-lg border border-slate-300 bg-input shadow-sm">
      <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-surface px-2 py-1.5">
        {tools.map((tool) => (
          <button
            key={tool.label}
            type="button"
            className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-primary-50 hover:text-accent"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(tool.command, "value" in tool ? tool.value : undefined)}
          >
            {tool.label}
          </button>
        ))}
        <button
          type="button"
          className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-primary-50 hover:text-accent"
          onMouseDown={(event) => event.preventDefault()}
          onClick={addLink}
        >
          Link
        </button>
      </div>
      <div
        ref={ref}
        role="textbox"
        aria-label={label}
        aria-multiline="true"
        contentEditable
        className="min-h-20 px-3 py-2 text-sm text-ink outline-none"
        onInput={() => emit(false)}
        onBlur={() => emit(true)}
      />
    </div>
  );
}

export function DeskRichTextView({
  html,
  emptyText = deskCopy.noDetails,
}: {
  html: string | null;
  emptyText?: string;
}) {
  const safe = sanitizeDeskHtml(html);
  if (!safe) return <p className="text-sm text-slate-500">{emptyText}</p>;
  return (
    <div
      className="desk-rich-text text-sm text-ink [&_a]:text-accent [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-slate-300 [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:text-base [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-slate-100 [&_pre]:p-3 [&_ul]:list-disc [&_ul]:pl-5"
      dangerouslySetInnerHTML={{ __html: safe }}
    />
  );
}

export function deskFieldClass() {
  return ui.input;
}
