export type AttachTriggerKind = "none" | "direct" | "menu";

export function attachTriggerKind(sourceCount: number, modeCount: number): AttachTriggerKind {
  if (sourceCount === 0 && modeCount === 0) return "none";
  if (sourceCount === 1 && modeCount === 0) return "direct";
  return "menu";
}

export function researchModeState({
  available,
  selected,
  disabled,
  streaming,
}: {
  available: boolean;
  selected: boolean;
  disabled: boolean;
  streaming: boolean;
}) {
  return {
    visible: available,
    checked: selected,
    disabled: streaming || (!selected && disabled),
    removable: selected && !streaming,
  };
}
