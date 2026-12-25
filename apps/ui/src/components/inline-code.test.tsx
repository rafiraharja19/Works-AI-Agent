// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InlineCode } from "./inline-code";

describe("InlineCode", () => {
  it("memakai chip --code-inline-bg (bukan latar tema kode) dan font kode", () => {
    const { container } = render(<InlineCode>npm ci</InlineCode>);
    const el = container.querySelector("code[data-inline-code]")!;
    expect(el.className).toContain("bg-code-inline");
    expect(el.className).toContain("rounded-sm");
    expect((el as HTMLElement).style.background).toBe("");
    expect((el as HTMLElement).style.fontFamily).toBe("var(--font-code)");
  });
});
