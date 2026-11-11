// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CodeView } from "./code-view";

// Pola yang dipakai permukaan 9.9b: pratinjau teks/log (json), SKILL.md (markdown), diff skill (diff), sumber diagram (mermaid).
describe("CodeView as used by 9.9b surfaces", () => {
  beforeEach(() => document.documentElement.setAttribute("data-theme", "light"));
  afterEach(cleanup);

  it("applies active theme id and per-surface gutter", () => {
    const { container } = render(<CodeView code={"a\nb"} language="json" lineNumbers variant="compact" />);
    const pre = container.querySelector("pre")!;
    expect(pre.getAttribute("data-code-view")).not.toBeNull();
    expect(container.querySelectorAll("[data-line-number]").length).toBe(2);
  });

  it("tints added/removed lines for skill diffs without gutter", () => {
    const { container } = render(<CodeView code={"+new\n-old\n ctx"} diff variant="compact" />);
    expect([...container.querySelectorAll("[data-diff-line]")].map((l) => l.getAttribute("data-diff-line"))).toEqual(["add", "remove"]);
    expect(container.querySelector("[data-line-number]")).toBeNull();
  });

  it("accepts unknown language as plain text", () => {
    const { container } = render(<CodeView code="x" language="notalang" wrap />);
    expect(container.textContent).toBe("x");
  });
});
