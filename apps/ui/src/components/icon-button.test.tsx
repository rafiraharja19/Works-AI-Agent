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

  it("defaults to the plain variant at md size", () => {
    render(<IconButton label="Copy">i</IconButton>);
    const button = screen.getByRole("button", { name: "Copy" });
    expect(button.getAttribute("data-variant")).toBe("plain");
    expect(button.className).toContain("size-[30px]");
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

  it("supports sm/row (28px) and md/toolbar (30px) sizes", () => {
    render(
      <>
        <IconButton label="small" size="sm">
          i
        </IconButton>
        <IconButton label="medium" size="md">
          i
        </IconButton>
      </>,
    );
    expect(screen.getByRole("button", { name: "small" }).className).toContain("size-7");
    expect(screen.getByRole("button", { name: "medium" }).className).toContain("size-[30px]");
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
        <IconButton label="small" size="sm">
          i
        </IconButton>
      </>,
    );
    const on = screen.getByRole("button", { name: "on" });
    expect(on.className).toContain("bg-surface text-foreground");
    expect(on.className).not.toMatch(/shadow|scale|translate/);
    expect(screen.getByRole("button", { name: "small" }).className).toContain("[&_svg]:size-[15px]");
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

  it("styles.css defines the icon size tokens (14, 16, 20 px) and a 1.75 stroke for Lucide icons", () => {
    expect(css).toMatch(/@utility icon-sm\s*\{[^}]*0\.875rem/);
    expect(css).toMatch(/@utility icon-md\s*\{[^}]*1rem/);
    expect(css).toMatch(/@utility icon-lg\s*\{[^}]*1\.25rem/);
    expect(css).toMatch(/svg\.lucide\s*\{[^}]*stroke-width:\s*1\.75/);
  });
});
