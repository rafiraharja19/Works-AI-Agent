/** Satu pembuka berkas (34.18c): jalur, baris opsional, sementara atau tetap. */
import { beforeEach, describe, expect, it } from "vitest";
import { openFileInTab } from "@/lib/file-preview";
import { createDefaultWorkspaceLayout, getActiveTab, getWorkspaceLayout, resetWorkspaceStore } from "@/lib/workspace";

const fileTabs = () =>
  Object.values(getWorkspaceLayout().groups)
    .flatMap((group) => group.tabs)
    .filter((tab) => tab.kind === "file-preview")
    .map((tab) => [tab.filePath, Boolean(tab.isPreview), tab.conversationId]);

describe("openFileInTab", () => {
  beforeEach(() => resetWorkspaceStore(createDefaultWorkspaceLayout()));

  it("bawaan tab tetap; sementara diganti berikutnya; yang sudah terbuka difokuskan", () => {
    openFileInTab("C:\\tetap.ts");
    openFileInTab("C:\\a.ts", { preview: true });
    openFileInTab("C:\\b.ts", { preview: true, conversationId: "c1" });
    openFileInTab("C:\\tetap.ts", { preview: true });
    expect(fileTabs()).toEqual([
      ["C:\\tetap.ts", false, undefined],
      ["C:\\b.ts", true, "c1"],
    ]);
    expect(getActiveTab(getWorkspaceLayout())?.filePath).toBe("C:\\tetap.ts");
  });
});
