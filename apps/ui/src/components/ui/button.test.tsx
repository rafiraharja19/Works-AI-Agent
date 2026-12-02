// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button, buttonVariants } from "@/components/ui/button";

afterEach(cleanup);

describe("Button", () => {
  it("renders a native button that never submits a form by default", () => {
    render(<Button>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
  });

  it("lets the caller opt in to submit", () => {
    render(<Button type="submit">Send</Button>);
    expect(screen.getByRole("button", { name: "Send" }).getAttribute("type")).toBe("submit");
  });

  it("defaults to the secondary variant at medium size; primary must be explicit (22U U-0)", () => {
    render(<Button>Go</Button>);
    const button = screen.getByRole("button", { name: "Go" });
    expect(button.getAttribute("data-variant")).toBe("secondary");
    expect(button.className).not.toContain("bg-primary");
    expect(button.className).toContain("h-8");
  });

  it.each([
    ["primary", "bg-primary"],
    ["secondary", "border-hairline-strong"],
    ["plain", "hover:bg-surface-2"],
    ["destructive", "bg-destructive"],
  ] as const)("variant %s uses its design tokens", (variant, marker) => {
    render(<Button variant={variant}>x</Button>);
    const button = screen.getByRole("button", { name: "x" });
    expect(button.getAttribute("data-variant")).toBe(variant);
    expect(button.className).toContain(marker);
  });

  it("has a pressed (active:) state for every variant", () => {
    for (const variant of ["primary", "secondary", "plain", "destructive"] as const) {
      expect(buttonVariants({ variant })).toMatch(/active:/);
    }
  });

  it("gives direct buttonVariants() callers no conflicting classes (25b.16)", () => {
    const plain = buttonVariants({ variant: "plain", size: "sm" }).split(" ");
    expect(plain).toEqual(expect.arrayContaining(["text-accent-link", "text-control", "font-normal"]));
    for (const lost of ["text-foreground", "text-body", "font-semibold"]) expect(plain).not.toContain(lost);
    const secondary = buttonVariants({ variant: "secondary", size: "sm" }).split(" ");
    expect(secondary).toContain("bg-background");
    expect(secondary).not.toContain("bg-surface-2");
    expect(buttonVariants({ variant: "secondary", size: "sm", className: "px-3" }).split(" ")).not.toContain("px-2.5");
  });

  it("dims a disabled button to 40% and ignores clicks", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Off
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Off" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.className).toContain("disabled:opacity-40");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("supports sm and icon sizes", () => {
    render(
      <>
        <Button size="sm">Small</Button>
        <Button size="icon" aria-label="Icon">
          i
        </Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Small" }).className).toContain("text-control");
    expect(screen.getByRole("button", { name: "Icon" }).className).toContain("size-8");
  });

  it("renders the child element with asChild and does not force a button type on it", () => {
    render(
      <Button asChild variant="secondary">
        <a href="#x">Link</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Link" });
    expect(link.getAttribute("type")).toBeNull();
    expect(link.getAttribute("data-variant")).toBe("secondary");
  });

  it("keeps the caller's className last so it can adjust layout", () => {
    render(<Button className="w-full">Wide</Button>);
    expect(screen.getByRole("button", { name: "Wide" }).className).toMatch(/w-full$/);
  });
});

describe("variant names", () => {
  const source = readFileSync(new NodeURL("./button.tsx", import.meta.url), "utf8");

  it("no longer defines the legacy variants or legacy CSS classes", () => {
    for (const legacy of ["btn-primary", "btn-secondary", "outline_accent", "ghost:", "outline:", "link:", "accent:", "default:"]) {
      expect(source, legacy).not.toContain(legacy);
    }
  });

  it("is not used with legacy variant names anywhere in the UI", () => {
    const files = import.meta.glob("/src/**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const offenders = Object.entries(files)
      .filter(([path, text]) => text.includes("components/ui/button") && /<Button[^>]*variant="(outline|ghost|default|accent|outline_accent|link)"/s.test(text))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });
});
