/** Tab sementara (34.18c): satu per grup, diganti berkas berikutnya, kecuali ditahan atau disematkan. */
import { describe, expect, it } from "vitest";
import {
  createDefaultWorkspaceLayout,
  deserializeWorkspaceLayout,
  keepTab,
  moveTabToGroup,
  openOrFocusTab,
  serializeWorkspaceLayout,
  splitGroup,
  togglePinTab,
  type WorkspaceLayoutModel,
} from "./index";

const file = (model: WorkspaceLayoutModel, filePath: string, isPreview?: boolean, groupId?: string) =>
  openOrFocusTab(model, { kind: "file-preview", filePath, isPreview }, { groupId });
const files = (model: WorkspaceLayoutModel, groupId = "g0") =>
  model.groups[groupId]!.tabs.filter((tab) => tab.kind === "file-preview").map((tab) => [tab.filePath, Boolean(tab.isPreview)]);
const tabFor = (model: WorkspaceLayoutModel, filePath: string) =>
  Object.values(model.groups).flatMap((group) => group.tabs).find((tab) => tab.filePath === filePath)!;

describe("tab sementara", () => {
  it("berkas berikutnya menggantikan tab sementara di tempat yang sama", () => {
    let model = file(createDefaultWorkspaceLayout(), "C:\\a.ts", true);
    model = file(model, "C:\\tetap.ts");
    const slot = model.groups.g0!.tabs.findIndex((tab) => tab.filePath === "C:\\a.ts");
    model = file(model, "C:\\b.ts", true);
    expect(files(model)).toEqual([["C:\\b.ts", true], ["C:\\tetap.ts", false]]);
    expect(model.groups.g0!.tabs[slot]!.filePath).toBe("C:\\b.ts");
    expect(model.groups.g0!.activeTabId).toBe(tabFor(model, "C:\\b.ts").id);
    expect(model.groups.g0!.recentTabIds).toHaveLength(model.groups.g0!.tabs.length);
  });

  it("tab yang ditahan atau disematkan tidak diganti", () => {
    let model = file(createDefaultWorkspaceLayout(), "C:\\a.ts", true);
    model = keepTab(model, "g0", tabFor(model, "C:\\a.ts").id);
    model = file(model, "C:\\b.ts", true);
    model = togglePinTab(model, "g0", tabFor(model, "C:\\b.ts").id);
    model = file(model, "C:\\c.ts", true);
    expect(files(model).map(([path]) => path).sort()).toEqual(["C:\\a.ts", "C:\\b.ts", "C:\\c.ts"]);
    expect(tabFor(model, "C:\\b.ts").isPreview).toBeUndefined();
  });

  it("berkas yang sudah terbuka difokuskan; buka tetap menahannya", () => {
    let model = file(createDefaultWorkspaceLayout(), "C:\\Kerja\\a.ts", true);
    const id = tabFor(model, "C:\\Kerja\\a.ts").id;
    model = file(model, "c:/kerja/A.ts", true);
    expect(files(model)).toEqual([["C:\\Kerja\\a.ts", true]]);
    model = file(model, "C:\\Kerja\\a.ts", false);
    expect(files(model)).toEqual([["C:\\Kerja\\a.ts", false]]);
    expect(tabFor(model, "C:\\Kerja\\a.ts").id).toBe(id);
  });

  it("jalur relatif yang sama dari percakapan lain tidak memakai tab percakapan sebelumnya", () => {
    const from = (model: WorkspaceLayoutModel, conversationId: string | undefined, isPreview: boolean) =>
      openOrFocusTab(model, { kind: "file-preview", filePath: "src/a.ts", conversationId, isPreview });
    const owners = (model: WorkspaceLayoutModel) => model.groups.g0!.tabs.filter((tab) => tab.kind === "file-preview").map((tab) => tab.conversationId);
    let model = from(createDefaultWorkspaceLayout(), "c1", true);
    model = from(model, "c2", true);
    expect(owners(model)).toEqual(["c2"]);
    model = from(model, "c2", false);
    model = from(model, "c1", true);
    expect(owners(model)).toEqual(["c2", "c1"]);
    // Pembuka tanpa percakapan (Browse) tetap memfokuskan yang sudah ada.
    expect(owners(from(model, undefined, false))).toEqual(["c2", "c1"]);
  });

  it("satu tab sementara per grup, juga saat tab dipindah", () => {
    let model = file(createDefaultWorkspaceLayout(), "C:\\a.ts", true);
    model = splitGroup(model, "g0", "horizontal", { newGroupId: "g1" });
    model = file(model, "C:\\b.ts", true, "g1");
    expect(files(model, "g0")).toEqual([["C:\\a.ts", true]]);
    expect(files(model, "g1")).toEqual([["C:\\b.ts", true]]);
    model = moveTabToGroup(model, "g0", tabFor(model, "C:\\a.ts").id, "g1");
    expect(files(model, "g1")).toEqual([["C:\\b.ts", true], ["C:\\a.ts", false]]);
  });

  it("tersimpan dan terbaca; tata letak lama tetap terbaca sebagai tab tetap", () => {
    const model = file(createDefaultWorkspaceLayout(), "C:\\a.ts", true);
    expect(tabFor(deserializeWorkspaceLayout(serializeWorkspaceLayout(model)), "C:\\a.ts").isPreview).toBe(true);
    const old = serializeWorkspaceLayout(model).replace(',"isPreview":true', "");
    expect(tabFor(deserializeWorkspaceLayout(old), "C:\\a.ts").isPreview).toBeUndefined();
  });
});
