// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeatureBoundary } from "@/components/feature-boundary";

afterEach(cleanup);

function Boom(): never {
  throw new Error("render failed");
}

/** 14b.5b (K4): fitur sekunder yang melempar galat tidak menjatuhkan thread. */
describe("FeatureBoundary", () => {
  it("replaces only the failing part with a short note and keeps siblings alive", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <div>
        <p>thread stays</p>
        <FeatureBoundary label="chart">
          <Boom />
        </FeatureBoundary>
      </div>,
    );
    expect(screen.getByText("thread stays")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("This part could not be shown.");
    spy.mockRestore();
  });

  it("tries again when resetKey changes", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { rerender } = render(
      <FeatureBoundary resetKey="a">
        <Boom />
      </FeatureBoundary>,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    rerender(
      <FeatureBoundary resetKey="b">
        <p>recovered</p>
      </FeatureBoundary>,
    );
    expect(screen.getByText("recovered")).toBeTruthy();
    spy.mockRestore();
  });

  it("wraps artifacts, the artifact panel and Explain markers, and the root route has error and not-found pages", () => {
    const read = (path: string) => readFileSync(new NodeURL(path, import.meta.url), "utf8");
    expect(read("./chat-artifact-block.tsx")).toContain("<FeatureBoundary");
    expect(read("./chat-file-preview-panel.tsx")).toContain("<FeatureBoundary");
    expect(read("./chat-pane-content.tsx")).toContain("<FeatureBoundary");
    const root = read("../routes/__root.tsx");
    expect(root).toContain("errorComponent");
    expect(root).toContain("notFoundComponent");
  });
});
