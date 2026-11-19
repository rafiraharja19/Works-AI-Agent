// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DataSection } from "@/components/settings/data-section";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Data pane", () => {
  it("keeps audit log and old tool versions under a collapsed Advanced", async () => {
    stubBackend({
      "GET /api/settings/retention": { log_days: 90, audit_days: 365, backups_keep: 5, tool_versions_keep: 2 },
      "GET /api/backups": { backups: [], folder: "C:/x" },
    });
    renderWithApp(<DataSection />);
    expect(await screen.findByLabelText("Keep history for (days)")).toBeTruthy();
    expect(screen.queryByLabelText("Old tool versions to keep")).toBeNull();
    expect(screen.queryByLabelText("Keep audit log for (days)")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Advanced" }));
    expect(screen.getByLabelText("Old tool versions to keep")).toBeTruthy();
    expect(screen.getByLabelText("Keep audit log for (days)")).toBeTruthy();
  });
});
