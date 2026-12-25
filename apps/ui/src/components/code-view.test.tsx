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

  it("keeps the line number clear of the highlight bar on every row", () => {
    const { container } = render(<CodeView code={CODE} lineNumbers highlightLines={[2]} />);
    expect(lines(container).map((l) => l.style.paddingLeft)).toEqual(["6px", "6px", "6px", "6px"]);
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

  describe("unifiedDiff (9.9a)", () => {
    const DIFF = ["--- a/x.ts", "+++ b/x.ts", "@@ -20,3 +20,4 @@", " keep", "-old", "+new", "+more", " end"].join("\n");

    it("drops headers, shows old/new numbers and a sign column, always", () => {
      const { container } = render(<CodeView code={DIFF} unifiedDiff variant="card" language="typescript" />);
      const rows = lines(container).map((l) => [l.dataset.diffLine ?? "context", l.querySelector("[data-old-no]")?.textContent, l.querySelector("[data-new-no]")?.textContent, l.querySelector("[data-diff-sign]")?.textContent]);
      expect(rows).toEqual([
        ["context", "20", "20", ""],
        ["remove", "21", "", "−"],
        ["add", "", "21", "+"],
        ["add", "", "22", "+"],
        ["context", "22", "23", ""],
      ]);
    });

    it("does not depend on lineNumbers and card variant shows numbers without a diff", () => {
      const { container } = render(<CodeView code={"a\nb"} variant="card" />);
      expect([...container.querySelectorAll("[data-line-number]")].map((n) => n.textContent)).toEqual(["1", "2"]);
    });

    it("colors add/remove rows and signs from the active code theme", async () => {
      const { container } = render(<CodeView code={DIFF} unifiedDiff variant="card" />);
      await waitFor(() => expect(container.querySelector("pre")?.getAttribute("data-code-theme")).toBe("claude-light"));
      const add = container.querySelector<HTMLElement>("[data-diff-line=add]")!;
      expect(add.style.background).toContain("rgb(231, 244, 231)"); // #e7f4e7
      expect(add.querySelector<HTMLElement>("[data-diff-sign]")?.style.color).toBe("rgb(32, 134, 53)"); // #208635
    });
  });
});

describe("CodeView previewTheme sweep (3 themes × light/dark)", () => {
  afterEach(cleanup);
  it.each([
    ["claude-light", "light"],
    ["github-light", "light"],
    ["solarized-light", "light"],
    ["claude-dark", "dark"],
    ["dracula", "dark"],
    ["nord", "dark"],
  ] as const)("%s (%s) renders in its own theme regardless of app mode", async (id, mode) => {
    document.documentElement.setAttribute("data-theme", mode === "light" ? "dark" : "light");
    const { container } = render(<CodeView code={"const a = 1;"} language="typescript" lineNumbers previewTheme={{ id, mode }} />);
    const pre = container.querySelector("pre") as HTMLElement;
    await waitFor(() => expect(pre.dataset.codeTheme).toBe(id));
    await waitFor(() => expect(pre.dataset.codeHighlighted).toBe("true"));
    expect(pre.style.background).not.toBe("");
  });
});
