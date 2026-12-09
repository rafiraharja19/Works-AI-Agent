// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IconButton } from "@/components/icon-button";

afterEach(cleanup);

describe("IconButton", () => {
  it("is a named native button that never submits a form by default", () => {
    render(<IconButton label="Copy">i</IconButton>);
    const button = screen.getByRole("button", { name: "Copy" });
    expect(button.getAttribute("type")).toBe("button");
  });

  it("defaults to the plain variant at 32 px", () => {
    render(<IconButton label="Copy">i</IconButton>);
    const button = screen.getByRole("button", { name: "Copy" });
    expect(button.getAttribute("data-variant")).toBe("plain");
    expect(button.className).toContain("h-8");
  });

  it.each([
    ["plain", "hover:bg-surface "],
    ["secondary", "border-border-strong"],
    ["primary", "bg-primary"],
  ] as const)("variant %s uses its design tokens and has an active: state", (variant, marker) => {
    render(
      <IconButton label="x" variant={variant}>
        i
      </IconButton>,
    );
    const button = screen.getByRole("button", { name: "x" });
    expect(button.className).toContain(marker);
    if (variant !== "plain") expect(button.className).toMatch(/active:/); // plain: umpan balik tekan = scale global (4.1)
  });

  it("supports the 24/28/32/36 px scale", () => {
    render(
      <>
        <IconButton label="small" size={28}>
          i
        </IconButton>
        <IconButton label="medium" size={32}>
          i
        </IconButton>
        <IconButton label="tiny" size={24}>
          i
        </IconButton>
        <IconButton label="large" size={36}>
          i
        </IconButton>
      </>,
    );
    for (const [name, h] of [["tiny", "h-6"], ["small", "h-7"], ["medium", "h-8"], ["large", "h-9"]]) {
      expect(screen.getByRole("button", { name }).className).toContain(h);
    }
  });

  it("sizes its icon with the 16px icon token and dims to 40% when disabled", () => {
    const onClick = vi.fn();
    render(
      <IconButton label="off" disabled onClick={onClick}>
        i
      </IconButton>,
    );
    const button = screen.getByRole("button", { name: "off" });
    expect(button.className).toContain("[&_svg]:icon-md");
    expect(button.className).toContain("rounded-md");
    expect(button.className).toContain("disabled:opacity-40");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("pressed uses the hover surface and primary text, with no lift, scale or shadow", () => {
    render(
      <>
        <IconButton label="on" pressed>
          i
        </IconButton>
        <IconButton label="small" size={28}>
          i
        </IconButton>
      </>,
    );
    const on = screen.getByRole("button", { name: "on" });
    expect(on.className).toContain("bg-surface text-foreground");
    expect(on.className).not.toMatch(/shadow|scale|translate/);
    expect(screen.getByRole("button", { name: "small" }).className).toContain("[&_svg]:icon-md");
  });

  it("exposes the pressed state to assistive technology", () => {
    render(
      <IconButton label="Bold" pressed>
        i
      </IconButton>,
    );
    expect(screen.getByRole("button", { name: "Bold" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows a tooltip trigger only when asked", () => {
    render(
      <IconButton label="Download" showTooltip>
        i
      </IconButton>,
    );
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
  });

  it("defaults tooltip side to top when tooltipSide is omitted and there is room above", async () => {
    const origH = Object.getOwnPropertyDescriptor(document.documentElement, "clientHeight");
    const origW = Object.getOwnPropertyDescriptor(document.documentElement, "clientWidth");
    Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: 800 });
    Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 1280 });
    const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.tagName === "BUTTON") {
        return { top: 200, bottom: 230, left: 200, right: 230, width: 30, height: 30, x: 200, y: 200, toJSON: () => ({}) } as DOMRect;
      }
      return { top: 0, bottom: 28, left: 0, right: 80, width: 80, height: 28, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    try {
      render(
        <IconButton label="Download" showTooltip>
          i
        </IconButton>,
      );
      fireEvent.focus(screen.getByRole("button", { name: "Download" }));
      const tooltip = await screen.findByRole("tooltip", { name: "Download" });
      const content = tooltip.closest("[data-side]");
      expect(content?.getAttribute("data-side")).toBe("top");
    } finally {
      rectSpy.mockRestore();
      if (origH) Object.defineProperty(document.documentElement, "clientHeight", origH);
      else delete (document.documentElement as unknown as Record<string, unknown>).clientHeight;
      if (origW) Object.defineProperty(document.documentElement, "clientWidth", origW);
      else delete (document.documentElement as unknown as Record<string, unknown>).clientWidth;
    }
  });

  it("forwards tooltipSide to TooltipContent even when there is room above", async () => {
    const origH = Object.getOwnPropertyDescriptor(document.documentElement, "clientHeight");
    const origW = Object.getOwnPropertyDescriptor(document.documentElement, "clientWidth");
    Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: 800 });
    Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 1280 });
    const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.tagName === "BUTTON") {
        return { top: 200, bottom: 230, left: 200, right: 230, width: 30, height: 30, x: 200, y: 200, toJSON: () => ({}) } as DOMRect;
      }
      return { top: 0, bottom: 28, left: 0, right: 80, width: 80, height: 28, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    try {
      render(
        <IconButton label="New side chat" showTooltip tooltipSide="bottom">
          i
        </IconButton>,
      );
      fireEvent.focus(screen.getByRole("button", { name: "New side chat" }));
      const tooltip = await screen.findByRole("tooltip", { name: "New side chat" });
      const content = tooltip.closest("[data-side]");
      expect(content?.getAttribute("data-side")).toBe("bottom");
    } finally {
      rectSpy.mockRestore();
      if (origH) Object.defineProperty(document.documentElement, "clientHeight", origH);
      else delete (document.documentElement as unknown as Record<string, unknown>).clientHeight;
      if (origW) Object.defineProperty(document.documentElement, "clientWidth", origW);
      else delete (document.documentElement as unknown as Record<string, unknown>).clientWidth;
    }
  });

  it("flips a default top tooltip to bottom when button is near the window controls strip", async () => {
    render(
      <IconButton label="Top bar action" showTooltip>
        i
      </IconButton>,
    );
    fireEvent.focus(screen.getByRole("button", { name: "Top bar action" }));
    const tooltip = await screen.findByRole("tooltip", { name: "Top bar action" });
    const content = tooltip.closest("[data-side]");
    expect(content?.getAttribute("data-side")).toBe("bottom");
  });
});

describe("design rules", () => {
  const source = readFileSync(new NodeURL("./icon-button.tsx", import.meta.url), "utf8");
  const css = readFileSync(new NodeURL("../styles.css", import.meta.url), "utf8");

  it("icon-button.tsx has no legacy variant names, transition-all or ad-hoc icon size", () => {
    for (const legacy of ['"ghost"', '"outline"', '"solid"', "transition-all", "[&_svg]:size-4", "rounded-lg", "ring-offset-"]) {
      expect(source, legacy).not.toContain(legacy);
    }
  });

  it("no UI file passes a legacy variant name to IconButton", () => {
    const files = import.meta.glob("/src/**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const offenders = Object.entries(files)
      .filter(([, text]) => /<IconButton[^>]*variant="(outline|ghost|solid)"/s.test(text))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  // subagents-card: Stop 22 px sengaja (pemilik, 29.9b): baris padat sejajar avatar 22 px.
  // chat-archive-dialog: 40 px sengaja (sejajar baris min-h-10, target sentuh); di luar skala, menunggu keputusan pemilik.
  it("no UI file overrides IconButton size with a local size-*/h-*/w-* class (use the size prop)", () => {
    const files = import.meta.glob("/src/**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const offenders = Object.entries(files)
      .filter(([path, text]) => !path.endsWith(".test.tsx") && !path.endsWith("/chat-archive-dialog.tsx") && !path.endsWith("/inspector/subagents-card.tsx") && /<IconButton\b[^>]*className="[^"]*\b(size|h|w)-(\d|\[)/s.test(text))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it("styles.css defines the icon size tokens (14, 16, 20 px) and a 1.75 stroke for Lucide icons", () => {
    expect(css).toMatch(/@utility icon-sm\s*\{[^}]*0\.875rem/);
    expect(css).toMatch(/@utility icon-md\s*\{[^}]*1rem/);
    expect(css).toMatch(/@utility icon-lg\s*\{[^}]*1\.25rem/);
    expect(css).toMatch(/svg\.lucide\s*\{[^}]*stroke-width:\s*1\.75/);
  });
});
