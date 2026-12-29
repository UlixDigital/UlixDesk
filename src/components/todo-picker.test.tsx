/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { TodoPicker } from "@/components/todo-picker";
import { todoCopy } from "@/lib/todo-copy";

vi.mock("@/app/projects/todo-actions", () => ({ createPickerTodoAction: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("TodoPicker", () => {
  it("separates a closed task's title from its state", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    for (const label of [todoCopy.done, todoCopy.archived]) {
      await act(async () => {
        root.render(
          createElement(TodoPicker, {
            idPrefix: "entry",
            projectId: "project-1",
            todos: [],
            pinned: { id: "todo-1", projectId: "project-1", title: "QA Sim: Build Homepage Hero", label },
            todoId: "todo-1",
            onTodoId: () => {},
          }),
        );
      });
      const option = container.querySelector("[role='option'][aria-selected='true']");
      expect(option?.textContent).toBe(`QA Sim: Build Homepage Hero (${label})`);
    }
    await act(async () => root.unmount());
    container.remove();
  });
});
