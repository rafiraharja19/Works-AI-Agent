import { resetSidebarWidth } from "@/lib/app-shell";
import type { WorkspaceBuiltInPreset } from "@/lib/workspace";
import type { WorkspaceActions } from "./workspace-context";

export const WORKSPACE_PRESET_ITEMS: ReadonlyArray<{
  id: WorkspaceBuiltInPreset;
  label: string;
  description: string;
}> = [
  { id: "1", label: "1", description: "Single pane" },
  { id: "2x1", label: "2×1", description: "2 columns" },
  { id: "1x2", label: "1×2", description: "2 rows" },
  { id: "1+3", label: "1+3", description: "1 left + 3 right" },
  { id: "2x2", label: "2×2", description: "2×2 grid" },
  { id: "4x1", label: "4×1", description: "4 columns" },
];

export function applyPresetWithSidebarSync(
  preset: WorkspaceBuiltInPreset,
  applyPreset: WorkspaceActions["applyPreset"],
  setRail: (rail: boolean) => void,
): void {
  applyPreset(preset);
  if (preset === "4x1") {
    setRail(true);
  } else if (preset === "1" || preset === "2x1") {
    setRail(false);
  }
}

export function resetWorkspaceAndSidebar(resetProportions: WorkspaceActions["resetProportions"]): void {
  resetProportions();
  resetSidebarWidth();
}
