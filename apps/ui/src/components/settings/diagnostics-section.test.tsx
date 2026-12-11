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

describe("Diagnostics: Health checks and Connection gating", () => {
  const base = { "GET /health": { status: "healthy" }, "GET /api/providers": { providers: [] } };
  const checks = [
    { id: "docker", status: "ok", code: "available", data: {} },
    { id: "disk_space", status: "fail", code: "low", data: { free_bytes: 100 * 1024 ** 2 } },
    { id: "backup_age", status: "warn", code: "none", data: { limit_days: 7 } },
  ];

  it("starts not run, then lists failed first and stays read-only", async () => {
    stubBackend({ ...base, "GET /api/diagnostics": { checks } });
    renderWithApp(<DiagnosticsSection />);
    const card = await screen.findByTestId("health-checks");
    expect(card.textContent).toContain("Not run yet.");
    fireEvent.click(screen.getByRole("button", { name: "Run checks" }));
    expect(await screen.findByText(/1 failed, 1 warning, 1 ok/)).toBeTruthy();
    const badges = Array.from(card.querySelectorAll("span")).map((n) => n.textContent).filter((t) => t === "Failed" || t === "Warning" || t === "OK");
    expect(badges.slice(0, 3)).toEqual(["Failed", "Warning", "OK"]);
    expect(screen.getByRole("button", { name: "Run again" })).toBeTruthy();
  });

  it("shows Connection rows only in Developer mode", async () => {
    stubBackend({ ...base, "GET /api/diagnostics": { checks: [] } });
    renderWithApp(<DiagnosticsSection />);
    await screen.findByText("Works is running");
    expect(screen.queryByText("Session token")).toBeNull();
    expect(screen.queryByText("Backend address")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Developer mode" }));
    expect(await screen.findByText("Session token")).toBeTruthy();
    expect(screen.getByText("Backend address")).toBeTruthy();
  });
});
