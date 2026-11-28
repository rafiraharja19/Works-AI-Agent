// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SOURCE_PANE, buildSettingsIndex, findTarget, parseSource, searchSettings, splitMatch } from "./settings-index";

const DIR = join(__dirname, "../components/settings");
const files = readdirSync(DIR).filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"));
const sources = Object.fromEntries(files.map((f) => [f.replace(/\.tsx$/, ""), readFileSync(join(DIR, f), "utf8")]));
const panes = [...new Set(Object.values(SOURCE_PANE))].map((id) => ({ id, label: id }));

describe("settings-index", () => {
  it("membaca kartu dan opsi dari sumber", () => {
    const { cards, options } = parseSource(`<PaneCard title="Rules" note="x"><Row label="Tool activity" description="d" /><PaneSwitch\n label="Smart approval"\n checked /></PaneCard>`);
    expect(cards).toEqual(["Rules"]);
    expect(options).toEqual(["Tool activity", "Smart approval"]);
  });

  it("menemukan pane, kartu, dan opsi nyata", () => {
    const index = buildSettingsIndex(sources, panes);
    expect(index.some((e) => e.kind === "pane" && e.paneId === "chat")).toBe(true);
    expect(index).toContainEqual({ kind: "option", paneId: "chat", label: "Tool activity" });
    expect(index).toContainEqual({ kind: "option", paneId: "chat", label: "Show style dashboard" });
    expect(index).toContainEqual({ kind: "card", paneId: "approvals", label: "Approval requests" });
    expect(index.filter((e) => e.kind === "card").length).toBeGreaterThan(10);
    expect(index.filter((e) => e.kind === "option").length).toBeGreaterThan(30);
  });

  it("tanpa entri yatim: tiap berkas pane terpetakan dan tiap pemetaan menunjuk berkas nyata", () => {
    for (const [file, source] of Object.entries(sources)) {
      const { cards, options } = parseSource(source);
      if (cards.length + options.length) expect(SOURCE_PANE[file], `${file} belum ada di SOURCE_PANE`).toBeTruthy();
    }
    for (const file of Object.keys(SOURCE_PANE)) expect(sources[file], `${file} tidak ada`).toBeDefined();
  });

  it("entri Models & keys membawa segmennya (22.2-r)", () => {
    const index = buildSettingsIndex(sources, panes);
    expect(index).toContainEqual({ kind: "card", paneId: "models", label: "Providers", segment: "pm" });
    expect(index).toContainEqual({ kind: "card", paneId: "models", label: "Model catalog", segment: "pm" });
    expect(index).toContainEqual({ kind: "card", paneId: "models", label: "Roles", segment: "roles" });
    expect(index).toContainEqual({ kind: "card", paneId: "models", label: "API keys", segment: "keys" });
    expect(index).toContainEqual({ kind: "card", paneId: "models", label: "Google sign-in", segment: "google" });
    expect(index).toContainEqual({ kind: "card", paneId: "models", label: "Google Drive", segment: "google" });
    expect(index).toContainEqual({ kind: "card", paneId: "models", label: "Checklist", segment: "google" });
    expect(index.filter((e) => e.paneId !== "models" && e.segment)).toEqual([]);
  });

  it("pane yang tersembunyi tidak ikut", () => {
    const index = buildSettingsIndex(sources, [{ id: "chat", label: "Chat" }]);
    expect(new Set(index.map((e) => e.paneId))).toEqual(new Set(["chat"]));
  });

  it("pencarian: substring, urut pane → kartu → opsi, kosong bila query kosong", () => {
    const index = buildSettingsIndex(sources, [{ id: "chat", label: "Chat" }, { id: "approvals", label: "Approvals & safety" }]);
    expect(searchSettings(index, "  ")).toEqual([]);
    const r = searchSettings(index, "approval");
    expect(r[0].kind).toBe("pane");
    expect(r.map((e) => e.kind)).toEqual([...r.map((e) => e.kind)].sort((a, b) => ["pane", "card", "option"].indexOf(a) - ["pane", "card", "option"].indexOf(b)));
    expect(searchSettings(index, "TOOL ACTIVITY")).toContainEqual({ kind: "option", paneId: "chat", label: "Tool activity" });
  });

  it("splitMatch menandai bagian cocok", () => {
    expect(splitMatch("Tool activity", "tool")).toEqual([{ text: "Tool", hit: true }, { text: " activity", hit: false }]);
    expect(splitMatch("Chat", "zz")).toEqual([{ text: "Chat", hit: false }]);
  });

  it("findTarget: opsi → baris, kartu → section", () => {
    document.body.innerHTML = `<section><h2>Rules</h2><div id="row"><div><label>Tool activity</label></div></div></section>`;
    const row = findTarget(document.body, { kind: "option", paneId: "chat", label: "Tool activity" });
    expect(row?.id).toBe("row");
    expect(findTarget(document.body, { kind: "card", paneId: "chat", label: "Rules" })?.tagName).toBe("SECTION");
    expect(findTarget(document.body, { kind: "option", paneId: "chat", label: "Nope" })).toBeNull();
  });
});
