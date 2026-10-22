export type AttachTriggerKind = "none" | "direct" | "menu";

export function attachTriggerKind(sourceCount: number, modeCount: number): AttachTriggerKind {
  if (sourceCount === 0 && modeCount === 0) return "none";
  if (sourceCount === 1 && modeCount === 0) return "direct";
  return "menu";
}
