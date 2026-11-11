// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CodeView } from "./code-view";

const CODE = "const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;";
const lines = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-line]")];

describe("CodeView", () => {
  beforeEach(() => document.documentElement.setAttribute("data-theme", "light"));
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows gutter numbers starting at firstLine", () => {
    const { container } = render(<CodeView code={CODE} lineNumbers firstLine={10} />);
    expect([...container.querySelectorAll("[data-line-number]")].map((n) => n.textContent)).toEqual(["10", "11", "12", "13"]);
  });

  it("has no gutter by default", () => {
    const { container } = render(<CodeView code={CODE} />);
    expect(container.querySelector("[data-line-number]")).toBeNull();
  });

  it("marks highlightLines (set or array, gutter numbering)", () => {
    const { container } = render(<CodeView code={CODE} firstLine={5} highlightLines={[6, 7]} />);
    expect(lines(container).filter((l) => l.dataset.lineHighlight).map((l) => l.dataset.line)).toEqual(["6", "7"]);
  });

  it("scrolls focusLine into view and marks it", () => {
    const spy = vi.fn();
    HTMLElement.prototype.scrollIntoView = spy;
    const { container } = render(<CodeView code={CODE} focusLine={3} />);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.contexts[0]).toBe(container.querySelector('[data-line="3"]'));
    expect(container.querySelector('[data-line-focus="true"]')).not.toBeNull();
  });

  it("applies wrap and maxHeight", () => {
    const { container } = render(<CodeView code={CODE} wrap maxHeight={120} />);
    expect((container.querySelector("pre") as HTMLElement).style.maxHeight).toBe("120px");
    expect(lines(container)[0].lastElementChild).toHaveProperty("style.whiteSpace", "pre-wrap");
  });

  it("tags diff rows", () => {
    const { container } = render(<CodeView code={"@@ -1 +1 @@\n-old\n+new\n ctx"} diff />);
    expect(lines(container).map((l) => l.dataset.diffLine)).toEqual(["hunk", "remove", "add", undefined]);
  });

  it("shows plain text for a language without grammar, with the same lines", async () => {
    const { container } = render(<CodeView code={CODE} language="plantuml" />);
    await waitFor(() => expect(container.querySelector("pre")?.getAttribute("data-code-theme")).toBeTruthy());
    expect(container.querySelector("pre")?.getAttribute("data-code-highlighted")).toBeNull();
    expect(lines(container)).toHaveLength(4);
  });

  it("highlights known languages after the grammar loads and keeps the same line count", async () => {
    const { container } = render(<CodeView code={CODE} language="javascript" />);
    expect(lines(container)).toHaveLength(4);
    await waitFor(() => expect(container.querySelector("pre")?.getAttribute("data-code-highlighted")).toBe("true"), { timeout: 20000 });
    expect(lines(container)).toHaveLength(4);
    expect(container.querySelector("pre")?.textContent).toContain("const a = 1;");
  }, 30000);

  it("uses the default theme of the mode (dark)", async () => {
    document.documentElement.setAttribute("data-theme", "dark");
    const { container } = render(<CodeView code={CODE} />);
    await waitFor(() => expect(container.querySelector("pre")?.getAttribute("data-code-theme")).toBe("claude-dark"));
  });

  it("renders search marks inside tokens", () => {
    render(<CodeView code="hello world" marks={new Map([[0, [{ start: 6, end: 11, active: true }]]])} />);
    expect(screen.getByText("world").closest("mark")?.getAttribute("data-code-match-active")).toBe("true");
  });
});
