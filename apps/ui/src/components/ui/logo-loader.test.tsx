// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LOGO_W_PATH, LogoLoader } from "@/components/ui/logo-loader";

afterEach(cleanup);

describe("LogoLoader", () => {
  it("is a status region with a hidden text label", () => {
    render(<LogoLoader label="Starting Works…" />);
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Starting Works…");
    expect(status.querySelector(".sr-only")?.textContent).toBe("Starting Works…");
    expect(status.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("spins only with motion allowed and pulses under reduced motion", () => {
    const { container } = render(<LogoLoader />);
    const cls = container.querySelector("svg")?.getAttribute("class") ?? "";
    expect(cls).toContain("motion-safe:animate-[logo-loader-spin");
    expect(cls).toContain("motion-reduce:animate-[logo-loader-pulse");
  });

  it("uses the same W path as the app icon", () => {
    const icon = readFileSync(join(import.meta.dirname, "..", "..", "..", "..", "desktop", "assets", "icon.svg"), "utf8");
    expect(icon).toContain(`d="${LOGO_W_PATH}"`);
    const { container } = render(<LogoLoader />);
    expect(container.querySelector("path")?.getAttribute("d")).toBe(LOGO_W_PATH);
  });
});
