// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { createRef } from "react";
import { URL as NodeURL } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToolbarButton } from "@/components/toolbar-button";

afterEach(cleanup);

describe("ToolbarButton", () => {
  it("is a native button that never submits a form by default", () => {
    render(<ToolbarButton label="Copy">Copy</ToolbarButton>);
    expect(screen.getByRole("button", { name: "Copy" }).getAttribute("type")).toBe("button");
  });

  it("uses `label` as both the accessible name and the tooltip", () => {
    render(<ToolbarButton label="Download">i</ToolbarButton>);
    const button = screen.getByRole("button", { name: "Download" });
    expect(button.getAttribute("title")).toBe("Download");
  });

  it("exposes and styles the pressed state", () => {
    render(
      <ToolbarButton label="Wrap" pressed>
        i
      </ToolbarButton>,
    );
    const button = screen.getByRole("button", { name: "Wrap" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.className).toContain("bg-[var(--code-fg)]/15");
  });

  it("omits aria-pressed when it is not a toggle", () => {
    render(<ToolbarButton label="Run">i</ToolbarButton>);
    expect(screen.getByRole("button", { name: "Run" }).hasAttribute("aria-pressed")).toBe(false);
  });

  it("uses the 14px icon token and dims to 40% when disabled", () => {
    const onClick = vi.fn();
    render(
      <ToolbarButton label="Next" disabled onClick={onClick}>
        i
      </ToolbarButton>,
    );
    const button = screen.getByRole("button", { name: "Next" });
    expect(button.className).toContain("[&_svg]:icon-sm");
    expect(button.className).toContain("disabled:opacity-40");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("forwards ref and data attributes, and lets className override layout", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <ToolbarButton ref={ref} label="Preview" data-code-preview-button="true" className="w-full">
        i
      </ToolbarButton>,
    );
    const button = screen.getByRole("button", { name: "Preview" });
    expect(ref.current).toBe(button);
    expect(button.getAttribute("data-code-preview-button")).toBe("true");
    expect(button.className).toContain("w-full");
  });

  it("calls onClick", () => {
    const onClick = vi.fn();
    render(
      <ToolbarButton label="Copy" onClick={onClick}>
        i
      </ToolbarButton>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("single source of the code toolbar button", () => {
  const read = (name: string) => readFileSync(new NodeURL(`./${name}`, import.meta.url), "utf8");

  it("chat-code-block.tsx has no raw <button> and no private ACTION_CLASS", () => {
    const source = read("chat-code-block.tsx");
    expect(source).not.toMatch(/<button\b/);
    expect(source).not.toContain("ACTION_CLASS");
  });

  it("code-preview-panel.tsx and code-run-panel.tsx no longer keep their own copy", () => {
    for (const file of ["code-preview-panel.tsx", "code-run-panel.tsx"]) expect(read(file), file).not.toContain("ACTION_CLASS");
  });

  it("toolbar-button.tsx has no transition-all, arbitrary radius or ad-hoc icon size", () => {
    const source = read("toolbar-button.tsx");
    for (const bad of ["transition-all", "rounded-[", "size-3", "ring-accent"]) expect(source, bad).not.toContain(bad);
  });
});
