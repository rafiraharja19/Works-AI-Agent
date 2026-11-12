// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { CAPABILITY_SECTIONS, buildCapabilitiesExport, capabilitiesFileName } from "@/lib/capabilities-export";
import { stubBackend } from "@/test/render";

afterEach(() => vi.unstubAllGlobals());

const NOW = new Date("2026-10-31T08:00:00Z");

describe("capabilities export", () => {
  it("collects every section from existing GET routes and stamps format, version and date", async () => {
    const handlers = Object.fromEntries(Object.entries(CAPABILITY_SECTIONS).map(([section, path]) => [`GET ${path}`, { section }]));
    const calls = stubBackend(handlers);
    const result = await buildCapabilitiesExport(NOW);
    expect(result).toMatchObject({ format: "works-capabilities", version: 1, exported_at: "2026-10-31T08:00:00.000Z", errors: {} });
    expect(Object.keys(result.sections).sort()).toEqual(Object.keys(CAPABILITY_SECTIONS).sort());
    expect(calls.every((call) => call.key.startsWith("GET "))).toBe(true);
    expect(calls).toHaveLength(Object.keys(CAPABILITY_SECTIONS).length);
  });

  it("only reads: no write route and no per-server env or secret route is ever called", () => {
    for (const path of Object.values(CAPABILITY_SECTIONS)) {
      expect(path).not.toMatch(/\/env\b|secret|token|vault/i);
    }
  });

  it("keeps going when one section fails and records the reason instead", async () => {
    const handlers = Object.fromEntries(Object.entries(CAPABILITY_SECTIONS).filter(([section]) => section !== "plugins").map(([section, path]) => [`GET ${path}`, { section }]));
    stubBackend(handlers); // GET /api/plugins -> 404
    const result = await buildCapabilitiesExport(NOW);
    expect(Object.keys(result.errors)).toEqual(["plugins"]);
    expect(result.sections.plugins).toBeUndefined();
    expect(result.sections.skills).toEqual({ section: "skills" });
  });

  it("names the file by date", () => {
    expect(capabilitiesFileName(NOW)).toBe("works-capabilities-2026-10-31.json");
  });
});
