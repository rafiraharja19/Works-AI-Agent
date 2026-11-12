// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiagnosticsSection } from "@/components/settings/diagnostics-section";
import { CAPABILITY_SECTIONS } from "@/lib/capabilities-export";
import { localSink } from "@/lib/files/sinks/local";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Diagnostics: export capabilities", () => {
  it("saves one JSON file with every section and reports it", async () => {
    const handlers: Record<string, unknown> = { "GET /health": { status: "ok" }, "GET /api/providers": { providers: [] }, ...Object.fromEntries(Object.entries(CAPABILITY_SECTIONS).map(([section, path]) => [`GET ${path}`, { section }])) };
    stubBackend(handlers);
    const save = vi.spyOn(localSink, "save").mockResolvedValue({ ok: true });
    renderWithApp(<DiagnosticsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Export capabilities…" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [blob, name] = save.mock.calls[0]!;
    expect(name).toMatch(/^works-capabilities-\d{4}-\d{2}-\d{2}\.json$/);
    const saved = JSON.parse(await (blob as Blob).text());
    expect(saved).toMatchObject({ format: "works-capabilities", version: 1 });
    expect(Object.keys(saved.sections).sort()).toEqual(Object.keys(CAPABILITY_SECTIONS).sort());
    expect((await screen.findByTestId("capabilities-summary")).textContent).toBe("Saved with every section.");
  });

  it("tells which sections could not be read", async () => {
    stubBackend({ "GET /health": { status: "ok" }, "GET /api/providers": { providers: [] }, "GET /api/skills": { skills: [] } }); // sisanya 404
    vi.spyOn(localSink, "save").mockResolvedValue({ ok: true });
    renderWithApp(<DiagnosticsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Export capabilities…" }));
    const summary = await screen.findByTestId("capabilities-summary");
    expect(summary.textContent).toMatch(/^Saved without: .*mcp_servers/);
    expect(summary.textContent).not.toMatch(/skills/);
  });
});

describe("Diagnostics: status and Developer mode", () => {
  it("shows the status card and stores the Developer mode switch", async () => {
    stubBackend({ "GET /health": { status: "healthy" }, "GET /api/providers": { providers: [{ id: "a", enabled: true, has_key: true, base_url: null }, { id: "b", enabled: true, has_key: false, base_url: null }] } });
    renderWithApp(<DiagnosticsSection />);
    expect(await screen.findByText("Works is running")).toBeTruthy();
    expect(await screen.findByText("1 provider ready")).toBeTruthy();
    const toggle = screen.getByRole("switch", { name: "Developer mode" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"));
    expect(window.localStorage.getItem("works.developerMode")).toBe("1");
    fireEvent.click(toggle);
    expect(window.localStorage.getItem("works.developerMode")).toBe("0");
  });
});
