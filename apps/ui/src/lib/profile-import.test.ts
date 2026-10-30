import { describe, expect, it } from "vitest";
import { importPayload, parseProfileFile, planImport } from "@/lib/profile-import";
import type { SubagentProfile, SubagentTool } from "@/lib/settings-api";

const good = { id: "analis-kode", name: "Code analyst", description: "Reads code.", instruction: "Read and report.", model: null, tools: ["read_file", "ghost_tool"], skills: ["sp-systematic-debugging", "gone-skill"], max_seconds: 300, max_steps: 10, max_result_chars: 4000 };

const tool = (name: string, selectable = true): SubagentTool => ({ name, selectable, source: "builtin", tier: "read", approval: false, description: name, available_to_parent: true });
const existing = (id: string): SubagentProfile => ({ id, name: id, description: "", instruction: "x", model: null, tools: [], skills: [], max_seconds: 120, max_steps: 6, max_result_chars: 2000, builtin: false, enabled: true });

describe("parseProfileFile", () => {
  it("accepts the draft format ({profiles: [...]}) and a bare list, applying backend defaults", () => {
    const wrapped = parseProfileFile(JSON.stringify({ version: 1, status: "draft", profiles: [good] }));
    expect(wrapped.errors).toEqual([]);
    expect(wrapped.profiles[0]).toMatchObject({ id: "analis-kode", max_seconds: 300, skills: ["sp-systematic-debugging", "gone-skill"] });
    const bare = parseProfileFile(JSON.stringify([{ id: "mini", name: "Mini", instruction: "Do it." }]));
    expect(bare.profiles[0]).toMatchObject({ id: "mini", description: "", model: null, tools: [], skills: [], max_seconds: 120, max_steps: 6, max_result_chars: 2000 });
  });

  it("reports bad files and bad profiles without dropping the good ones", () => {
    expect(parseProfileFile("not json").errors[0]).toMatch(/not valid JSON/);
    expect(parseProfileFile(JSON.stringify({ nothing: true })).errors[0]).toMatch(/No profiles found/);
    const mixed = parseProfileFile(
      JSON.stringify({
        profiles: [good, { ...good, id: "Bad_ID" }, { ...good, id: "dup" }, { ...good, id: "dup" }, { ...good, id: "x1", max_steps: 99 }, { ...good, id: "x2", extra: 1 }, { ...good, id: "x3", instruction: "" }, "oops"],
      }),
    );
    expect(mixed.profiles.map((p) => p.id)).toEqual(["analis-kode", "dup"]);
    expect(mixed.errors).toHaveLength(6);
    expect(mixed.errors.join("\n")).toMatch(/Bad_ID.*id must be lowercase/);
    expect(mixed.errors.join("\n")).toMatch(/"dup".*appears twice/);
    expect(mixed.errors.join("\n")).toMatch(/max_steps must be 1–20/);
    expect(mixed.errors.join("\n")).toMatch(/unknown fields extra/);
  });

  it("uses the same id rule as the backend: no underscore, at most 32 characters", () => {
    const ok = (id: string) => parseProfileFile(JSON.stringify([{ ...good, id }])).profiles.length === 1;
    expect(ok("a".repeat(32))).toBe(true);
    expect(ok("a".repeat(33))).toBe(false);
    expect(ok("with_underscore")).toBe(false);
    expect(ok("-leading")).toBe(false);
  });
});

describe("enabled in the file", () => {
  const parse = (extra: Record<string, unknown>) => parseProfileFile(JSON.stringify([{ ...good, ...extra }]));

  it("accepts true/false, rejects anything else", () => {
    expect(parse({ enabled: true }).profiles[0]?.enabled).toBe(true);
    expect(parse({ enabled: false }).profiles[0]?.enabled).toBe(false);
    expect(parse({}).profiles[0]?.enabled).toBeUndefined();
    expect(parse({ enabled: "ya" }).errors[0]).toMatch(/enabled must be true or false/);
  });

  it("starts a NEW profile without enabled turned off, keeps an explicit value, and never changes the switch of an existing profile", () => {
    const plan = (extra: Record<string, unknown>, existingIds: string[]) => planImport(parse(extra).profiles, existingIds.map(existing), [tool("read_file")], []);
    expect(importPayload(plan({}, [])[0]!).enabled).toBe(false);
    expect(importPayload(plan({ enabled: true }, [])[0]!).enabled).toBe(true);
    expect(importPayload(plan({ enabled: false }, [])[0]!).enabled).toBe(false);
    expect("enabled" in importPayload(plan({}, ["analis-kode"])[0]!)).toBe(false);
    expect(importPayload(plan({ enabled: true }, ["analis-kode"])[0]!).enabled).toBe(true);
  });
});

describe("planImport", () => {
  const profiles = parseProfileFile(JSON.stringify({ profiles: [good, { ...good, id: "peneliti" }] })).profiles;

  it("marks create vs update and lists tools and skills that are not available here", () => {
    const plan = planImport(profiles, [existing("peneliti")], [tool("read_file"), tool("delegate", false)], ["sp-systematic-debugging"]);
    expect(plan.map((item) => [item.profile.id, item.action])).toEqual([["analis-kode", "create"], ["peneliti", "update"]]);
    expect(plan[0]?.unknownTools).toEqual(["ghost_tool"]);
    expect(plan[0]?.unknownSkills).toEqual(["gone-skill"]);
  });

  it("treats a locked tool as unavailable and never sends unavailable tools to the backend", () => {
    const plan = planImport(parseProfileFile(JSON.stringify([{ ...good, tools: ["read_file", "delegate"] }])).profiles, [], [tool("read_file"), tool("delegate", false)], []);
    expect(plan[0]?.unknownTools).toEqual(["delegate"]);
    const payload = importPayload(plan[0]!);
    expect(payload.tools).toEqual(["read_file"]);
    expect("id" in payload).toBe(false);
    expect(payload.skills).toEqual(["sp-systematic-debugging", "gone-skill"]); // skill hilang hanya diperingatkan: backend tidak memeriksanya saat simpan
  });
});
