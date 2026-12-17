import { describe, expect, it } from "vitest";
import { createDefaultWorkspaceLayout } from "./index";
import { deserializeWorkspaceLayout, isAgentTabId, serializeWorkspaceLayout } from "./persistence";

const withAgentTab = () => {
  const model = createDefaultWorkspaceLayout();
  const group = model.groups[model.activeGroupId]!;
  group.tabs.push({ id: "agent-0123456789ab", kind: "browser", title: "Separate tab", isPinned: false, color: null, status: "idle", url: "https://example.com/", dormant: false });
  group.activeTabId = "agent-0123456789ab";
  group.recentTabIds.push("agent-0123456789ab");
  return { model, group };
};

describe("34.9c: tab agen tidak disimpan dan tidak dipulihkan", () => {
  it("mengenali hanya id buatan proses main", () => {
    expect(isAgentTabId("agent-0123456789ab")).toBe(true);
    expect(isAgentTabId("agent-1")).toBe(false);
    expect(isAgentTabId("browser-1")).toBe(false);
  });

  it("serialisasi membuang tab agen dan memindahkan tab aktif", () => {
    const { model, group } = withAgentTab();
    const raw = serializeWorkspaceLayout(model);
    expect(raw).not.toContain("agent-0123456789ab");
    expect(group.tabs.some((t) => t.id === "agent-0123456789ab")).toBe(true); // model asli tak diubah
    const back = deserializeWorkspaceLayout(raw);
    const restored = back.groups[back.activeGroupId]!;
    expect(restored.activeTabId).not.toBe("agent-0123456789ab");
    expect(restored.tabs.length).toBe(group.tabs.length - 1);
  });

  it("restore membuang tab agen dari data lama", () => {
    const { model } = withAgentTab();
    const back = deserializeWorkspaceLayout(JSON.stringify(model));
    const restored = back.groups[back.activeGroupId]!;
    expect(restored.tabs.some((t) => t.id.startsWith("agent-"))).toBe(false);
    expect(restored.recentTabIds.some((id) => id.startsWith("agent-"))).toBe(false);
  });
});
