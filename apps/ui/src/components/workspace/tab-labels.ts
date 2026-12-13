import type { WorkspaceTabKind } from "@/lib/workspace";

export const TAB_KIND_LABELS: Record<WorkspaceTabKind, string> = {
  chat: "Chat",
  "bot-chat": "Bot chat",
  "side-chat": "Side chat",
  terminal: "Terminal",
  browser: "Works browser",
  "file-preview": "File preview",
  "bot-settings": "Bot settings",
};
