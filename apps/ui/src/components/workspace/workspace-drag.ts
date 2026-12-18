import type { DragEvent } from "react";

export const TAB_DRAG_MIME = "application/x-works-tab-id";
export const TAB_GROUP_DRAG_MIME = "application/x-works-tab-group-id";
export const PANE_SWAP_DRAG_MIME = "application/x-works-pane-swap";
export const CHAT_DRAG_MIME = "application/x-works-chat-id";

export type ActiveWorkspaceDrag =
  | { kind: "tab"; tabId: string; sourceGroupId: string }
  | { kind: "pane-swap"; sourceGroupId: string }
  | { kind: "chat"; conversationId: string; title: string };

let activeDrag: ActiveWorkspaceDrag | null = null;

export function setActiveWorkspaceDrag(drag: ActiveWorkspaceDrag): void {
  activeDrag = drag;
}

export function getActiveWorkspaceDrag(): ActiveWorkspaceDrag | null {
  return activeDrag;
}

export function clearActiveWorkspaceDrag(): void {
  activeDrag = null;
}

/** Membaca payload drag baik dari state modul (untuk event dragover real Chromium) maupun DataTransfer (sintetis Vitest/CDP). */
export function readWorkspaceDrag(event: DragEvent<HTMLElement>): ActiveWorkspaceDrag | null {
  if (activeDrag) return activeDrag;

  const chatId = event.dataTransfer?.getData(CHAT_DRAG_MIME);
  if (chatId) {
    return { kind: "chat", conversationId: chatId, title: event.dataTransfer?.getData("text/plain") || "New chat" };
  }

  const swapSource = event.dataTransfer?.getData(PANE_SWAP_DRAG_MIME);
  if (swapSource) {
    return { kind: "pane-swap", sourceGroupId: swapSource };
  }

  const tabId = event.dataTransfer?.getData(TAB_DRAG_MIME);
  if (tabId) {
    const sourceGroupId = event.dataTransfer?.getData(TAB_GROUP_DRAG_MIME) || "";
    return { kind: "tab", tabId, sourceGroupId };
  }

  return null;
}
