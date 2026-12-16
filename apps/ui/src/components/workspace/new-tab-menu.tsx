import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, FolderOpen, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { UnstyledButton } from "@/components/ui/unstyled";
import { isRemoteBrowser } from "@/lib/api";
import { useChatStore } from "@/lib/chat-store";
import { notify } from "@/lib/notify";
import { PTY_SHELL } from "@/lib/terminal/session";
import { useInstalledShells } from "@/lib/terminal/shells";
import { useInstalledAgents } from "@/lib/terminal/agents";
import { NO_ANSWER_MESSAGE, openSideChatMessage, openSideChatTab } from "@/lib/side-chat/open";
import { cn } from "@/lib/utils";
import {
  detectOmniboxFilePath,
  detectOmniboxUrl,
  extractBrowserHostname,
  getActiveTab,
  getTabRegistryEntries,
  getWorkspaceLayout,
  getTabRegistryEntry,
  loadCreateRowIds,
  saveCreateRowIds,
  useWorkspaceLayout,
  type OpenTabInput,
  type TabRegistryEntry,
} from "@/lib/workspace";
import { WorkspaceTabIcon, type WorkspaceTabIconProps } from "./tab-meta";
import { useWorkspaceActions } from "./workspace-context";

export type NewTabBotInfo = {
  id: string;
  name: string;
  avatarUrl?: string;
  providerId?: string;
};

export type NewTabMenuProps = {
  groupId: string;
  isDesktop?: boolean;
  bots?: readonly NewTabBotInfo[];
  recentFiles?: readonly string[];
  children: ReactNode;
};

type OmniboxResultItem = {
  id: string;
  label: string;
  badge?: string;
  badgeTone?: "accent" | "neutral";
  iconProps: WorkspaceTabIconProps;
  run: () => void;
};

function baseFileName(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || "File preview";
}

const CREATE_ACCORDION_STORAGE_KEY = "works.workspaceCreateAccordion.v1";

function loadCreateAccordionOpen(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(CREATE_ACCORDION_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

function saveCreateAccordionOpen(open: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CREATE_ACCORDION_STORAGE_KEY, open ? "true" : "false");
  } catch {
    /* abaikan kegagalan storage */
  }
}

function createEntryBadge(kind: TabRegistryEntry["kind"]): string {
  switch (kind) {
    case "terminal":
      return "Shell";
    case "browser":
      return "Browser";
    case "file-preview":
      return "File";
    case "side-chat":
      return "Chat";
    default:
      return "Tab";
  }
}

function formatBotDisplayName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) return "Bot";
  return trimmed.replace(/^Works\s+/i, "");
}

export function NewTabMenu({
  groupId,
  isDesktop: isDesktopProp,
  bots: botsProp,
  recentFiles: recentFilesProp,
  children,
}: NewTabMenuProps) {
  const layout = useWorkspaceLayout();
  const actions = useWorkspaceActions();
  const chatStore = useChatStore();

  const isDesktop = isDesktopProp ?? !isRemoteBrowser();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState<boolean>(() => loadCreateAccordionOpen());
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [filePickMode, setFilePickMode] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [visibleCreateIds, setVisibleCreateIds] = useState<string[]>(() => loadCreateRowIds());

  const inputRef = useRef<HTMLInputElement>(null);
  const skipRestoreFocusRef = useRef(false);

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      skipRestoreFocusRef.current = false;
      setQuery("");
      setCreateOpen(loadCreateAccordionOpen());
      setCustomizeOpen(false);
      setFilePickMode(false);
      setActiveIndex(0);
      setVisibleCreateIds(loadCreateRowIds());
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, filePickMode]);

  const targetGroup = layout.groups[groupId] ?? layout.groups[layout.activeGroupId];
  const activeTab = getActiveTab(layout, groupId);

  const contextBot = useMemo<NewTabBotInfo | null>(() => {
    const botTab =
      (activeTab?.botId ? activeTab : null) ??
      targetGroup?.tabs.find((tab) => tab.isPinnedHome && tab.botId);
    if (!botTab?.botId) return null;
    const matchedProp = botsProp?.find((bot) => bot.id === botTab.botId);
    return {
      id: botTab.botId,
      name: formatBotDisplayName(matchedProp?.name || botTab.customTitle || botTab.title || botTab.botId),
      avatarUrl: matchedProp?.avatarUrl ?? botTab.botAvatarUrl,
      providerId: matchedProp?.providerId ?? botTab.providerId,
    };
  }, [activeTab, botsProp, targetGroup?.tabs]);

  const availableBots = useMemo<NewTabBotInfo[]>(() => {
    const byId = new Map<string, NewTabBotInfo>();
    if (contextBot) {
      byId.set(contextBot.id, contextBot);
    }
    for (const bot of botsProp ?? []) {
      if (!bot.id) continue;
      byId.set(bot.id, {
        ...bot,
        name: formatBotDisplayName(bot.name || bot.id),
      });
    }
    for (const group of Object.values(layout.groups)) {
      for (const tab of group.tabs) {
        if (!tab.botId || byId.has(tab.botId)) continue;
        byId.set(tab.botId, {
          id: tab.botId,
          name: formatBotDisplayName(tab.customTitle || tab.title || tab.botId),
          avatarUrl: tab.botAvatarUrl,
          providerId: tab.providerId,
        });
      }
    }
    return [...byId.values()];
  }, [botsProp, contextBot, layout.groups]);

  const collectedFiles = useMemo<string[]>(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const pushPath = (raw?: string | null) => {
      const cleaned = raw?.trim();
      if (!cleaned || seen.has(cleaned)) return;
      seen.add(cleaned);
      out.push(cleaned);
    };
    for (const path of recentFilesProp ?? []) pushPath(path);
    for (const group of Object.values(layout.groups)) {
      for (const tab of group.tabs) {
        if (tab.kind === "file-preview" && tab.filePath) pushPath(tab.filePath);
      }
    }
    return out;
  }, [layout.groups, recentFilesProp]);

  // Hanya shell yang terpasang (IPC 34.4); null = belum/tidak diketahui -> tampilkan semua.
  const installedShells = useInstalledShells();
  const createRowEntries = useMemo(
    () =>
      getTabRegistryEntries({ group: "create-row", isDesktop }).filter((entry) => {
        const ptyShell = entry.kind === "terminal" && entry.shellId ? PTY_SHELL[entry.shellId] : undefined;
        return !ptyShell || !installedShells || installedShells.has(ptyShell);
      }),
    [installedShells, isDesktop],
  );

  const visibleCreateEntries = useMemo(
    () => createRowEntries.filter((entry) => visibleCreateIds.includes(entry.id)),
    [createRowEntries, visibleCreateIds],
  );

  // Hanya agent yang terdeteksi terpasang oleh proses utama (34.5c); null/web -> kosong.
  const installedAgents = useInstalledAgents();
  const agentCliEntries = useMemo(
    () =>
      isDesktop
        ? (installedAgents ?? []).map((agent) => ({
            id: `terminal:agent-${agent.id}`,
            label: agent.label,
            agentCliId: agent.id,
            keywords: [agent.id, agent.label, "agent", "cli"] as const,
            createDefault: (_ctx?: { isDesktop?: boolean }): OpenTabInput => ({
              kind: "terminal",
              title: agent.label,
              shellId: "agent-cli",
              agentCliId: agent.id,
              dormant: false,
            }),
          }))
        : [],
    [installedAgents, isDesktop],
  );

  const toggleCreateVisibility = (id: string) => {
    setVisibleCreateIds((current) => {
      const next = current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id];
      saveCreateRowIds(next);
      return next;
    });
  };

  const closeMenu = useCallback((restoreFocus = false) => {
    skipRestoreFocusRef.current = !restoreFocus;
    setOpen(false);
  }, []);

  const launchRegistryEntry = useCallback(
    (entry: TabRegistryEntry) => {
      if (entry.id === "file-preview") {
        setFilePickMode(true);
        setQuery("");
        setActiveIndex(0);
        window.requestAnimationFrame(() => inputRef.current?.focus());
        return;
      }
      if (entry.kind === "chat") {
        actions.openNewChat(groupId);
        closeMenu();
        return;
      }
      if (entry.kind === "side-chat") {
        // Parent = the conversation of this pane's active chat tab (else the open conversation).
        const group = getWorkspaceLayout().groups[groupId];
        const active = group?.tabs.find((tab) => tab.id === group.activeTabId);
        const parent = (active?.kind === "chat" ? active.conversationId : undefined) ?? chatStore.conversationId;
        closeMenu();
        if (!parent) {
          notify.error(NO_ANSWER_MESSAGE);
          return;
        }
        void openSideChatTab(parent, actions.openTab, { groupId }).then((result) => {
          const message = openSideChatMessage(result);
          if (message) notify.error(message);
        });
        return;
      }
      actions.openTab(entry.createDefault({ isDesktop }), { groupId });
      closeMenu();
    },
    [actions, chatStore.conversationId, closeMenu, groupId, isDesktop],
  );

  const handleBrowseSystemFile = async () => {
    const pickFile = typeof window !== "undefined" ? window.works?.desktop?.pickFile : undefined;
    if (!pickFile) return;
    try {
      const picked = await pickFile("all");
      if (picked) {
        actions.openTab(
          {
            kind: "file-preview",
            filePath: picked,
            title: baseFileName(picked),
          },
          { groupId },
        );
        closeMenu();
      }
    } catch {
      /* batal atau dialog gagal dibuka */
    }
  };

  const results = useMemo<OmniboxResultItem[]>(() => {
    const trimmed = query.trim();
    const q = trimmed.toLowerCase();
    const items: OmniboxResultItem[] = [];
    const multiPane = Object.keys(layout.groups).length > 1;

    const botChatEntry = getTabRegistryEntry("bot-chat");
    const botSettingsEntry = getTabRegistryEntry("bot-settings");
    const chatEntry = getTabRegistryEntry("chat");

    if (filePickMode && !trimmed) {
      for (const filePath of collectedFiles) {
        const name = baseFileName(filePath);
        items.push({
          id: `file-suggest:${filePath}`,
          label: filePath,
          badge: "File",
          badgeTone: "neutral",
          iconProps: { kind: "file-preview", filePath, title: name },
          run: () => {
            actions.openTab({ kind: "file-preview", filePath, title: name }, { groupId });
            closeMenu();
          },
        });
      }
      return items;
    }

    if (trimmed) {
      const detectedUrl = detectOmniboxUrl(trimmed);
      if (detectedUrl && isDesktop) {
        const host = extractBrowserHostname(detectedUrl) ?? "Works browser";
        items.push({
          id: "omnibox:url",
          label: `Open URL: ${detectedUrl}`,
          badge: "Browser",
          badgeTone: "accent",
          iconProps: { kind: "browser", url: detectedUrl, dormant: false },
          run: () => {
            actions.openTab(
              {
                kind: "browser",
                url: detectedUrl,
                title: host,
                dormant: false,
              },
              { groupId },
            );
            closeMenu();
          },
        });
      }

      const detectedFile = detectOmniboxFilePath(trimmed);
      if (detectedFile) {
        const fileName = baseFileName(detectedFile);
        items.push({
          id: "omnibox:file",
          label: `Open file: ${detectedFile}`,
          badge: "File",
          badgeTone: "neutral",
          iconProps: { kind: "file-preview", filePath: detectedFile, title: fileName },
          run: () => {
            actions.openTab(
              {
                kind: "file-preview",
                filePath: detectedFile,
                title: fileName,
              },
              { groupId },
            );
            closeMenu();
          },
        });
      }

      // Filter tab yang sedang terbuka di seluruh grup split
      for (const [tGroupId, group] of Object.entries(layout.groups)) {
        for (const tab of group.tabs) {
          const title = tab.customTitle || tab.title;
          const hay = `${title} ${tab.url ?? ""} ${tab.filePath ?? ""} ${tab.kind}`.toLowerCase();
          if (!hay.includes(q)) continue;
          items.push({
            id: `open-tab:${tGroupId}:${tab.id}`,
            label: title,
            badge: multiPane ? `Open tab · ${tGroupId}` : "Open tab",
            badgeTone: "neutral",
            iconProps: {
              kind: tab.kind,
              providerId: tab.providerId,
              botAvatarUrl: tab.botAvatarUrl,
              shellId: tab.shellId,
              agentCliId: tab.agentCliId,
              url: tab.url,
              dormant: tab.dormant,
              filePath: tab.filePath,
              title,
            },
            run: () => {
              actions.activateGroup(tGroupId);
              actions.activateTab(tGroupId, tab.id);
              closeMenu();
            },
          });
        }
      }
    }

    // Lapis 3: Konteks Bot vs Non-Bot
    const addCandidate = (candidate: OmniboxResultItem, keywords = "") => {
      if (q) {
        const hay = `${candidate.label} ${keywords}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      items.push(candidate);
    };

    if (contextBot && botChatEntry && botSettingsEntry) {
      addCandidate(
        {
          id: `bot-context:${contextBot.id}`,
          label: `New chat with ${contextBot.name}`,
          badge: "Context",
          badgeTone: "accent",
          iconProps: {
            kind: "bot-chat",
            botAvatarUrl: contextBot.avatarUrl,
            providerId: contextBot.providerId,
          },
          run: () => {
            actions.openTab(
              botChatEntry.createDefault({
                botId: contextBot.id,
                botName: contextBot.name,
                botAvatarUrl: contextBot.avatarUrl,
                providerId: contextBot.providerId,
              }),
              { groupId },
            );
            closeMenu();
          },
        },
        `bot ${contextBot.id}`,
      );

      for (const bot of availableBots) {
        if (bot.id === contextBot.id) continue;
        addCandidate(
          {
            id: `bot:${bot.id}`,
            label: `Chat with ${bot.name}`,
            iconProps: {
              kind: "bot-chat",
              botAvatarUrl: bot.avatarUrl,
              providerId: bot.providerId,
            },
            run: () => {
              actions.openTab(
                botChatEntry.createDefault({
                  botId: bot.id,
                  botName: bot.name,
                  botAvatarUrl: bot.avatarUrl,
                  providerId: bot.providerId,
                }),
                { groupId },
              );
              closeMenu();
            },
          },
          `bot ${bot.id}`,
        );
      }

      if (chatEntry) {
        addCandidate(
          {
            id: "chat",
            label: chatEntry.label,
            iconProps: { kind: "chat" },
            run: () => {
              actions.openNewChat(groupId);
              closeMenu();
            },
          },
          (chatEntry.keywords ?? []).join(" "),
        );
      }

      addCandidate(
        {
          id: `bot-settings:${contextBot.id}`,
          label: `Bot settings: ${contextBot.name}`,
          iconProps: {
            kind: "bot-settings",
            botAvatarUrl: contextBot.avatarUrl,
          },
          run: () => {
            actions.openOrFocus(
              botSettingsEntry.createDefault({
                botId: contextBot.id,
                botName: contextBot.name,
                botAvatarUrl: contextBot.avatarUrl,
              }),
              { groupId },
            );
            closeMenu();
          },
        },
        `settings ${contextBot.id}`,
      );
    } else {
      if (chatEntry) {
        addCandidate(
          {
            id: "chat",
            label: chatEntry.label,
            iconProps: { kind: "chat" },
            run: () => {
              actions.openNewChat(groupId);
              closeMenu();
            },
          },
          (chatEntry.keywords ?? []).join(" "),
        );
      }

      if (botChatEntry) {
        for (const bot of availableBots) {
          addCandidate(
            {
              id: `bot:${bot.id}`,
              label: `Chat with ${bot.name}`,
              iconProps: {
                kind: "bot-chat",
                botAvatarUrl: bot.avatarUrl,
                providerId: bot.providerId,
              },
              run: () => {
                actions.openTab(
                  botChatEntry.createDefault({
                    botId: bot.id,
                    botName: bot.name,
                    botAvatarUrl: bot.avatarUrl,
                    providerId: bot.providerId,
                  }),
                  { groupId },
                );
                closeMenu();
              },
            },
            `bot ${bot.id}`,
          );
        }
      }

      for (const cli of agentCliEntries) {
        addCandidate(
          {
            id: cli.id,
            label: cli.label,
            badge: "CLI",
            badgeTone: "neutral",
            iconProps: {
              kind: "terminal",
              shellId: "agent-cli",
              agentCliId: cli.agentCliId,
            },
            run: () => {
              actions.openTab(cli.createDefault({ isDesktop }), { groupId });
              closeMenu();
            },
          },
          (cli.keywords ?? []).join(" "),
        );
      }
    }

    // Saat mencari dengan kata kunci, sertakan pula preset baris Create tab & Agent CLI bila belum ada
    if (q) {
      for (const entry of createRowEntries) {
        if (items.some((item) => item.id === entry.id)) continue;
        addCandidate(
          {
            id: entry.id,
            label: entry.label,
            iconProps: entry.createDefault({ isDesktop }),
            run: () => launchRegistryEntry(entry),
          },
          (entry.keywords ?? []).join(" "),
        );
      }
      if (contextBot) {
        for (const cli of agentCliEntries) {
          addCandidate(
            {
              id: cli.id,
              label: cli.label,
              badge: "CLI",
              badgeTone: "neutral",
              iconProps: {
                kind: "terminal",
                shellId: "agent-cli",
                agentCliId: cli.agentCliId,
              },
              run: () => {
                actions.openTab(cli.createDefault({ isDesktop }), { groupId });
                closeMenu();
              },
            },
            (cli.keywords ?? []).join(" "),
          );
        }
      }
    }

    // Percakapan recent
    const recentConvs = chatStore.conversations
      .filter((conv) => !conv.archived)
      .slice(0, q ? 12 : 5);
    for (const conv of recentConvs) {
      const title = conv.title?.trim() || "New chat";
      addCandidate(
        {
          id: `conv:${conv.id}`,
          label: title,
          badge: "Recent",
          badgeTone: "neutral",
          iconProps: { kind: "chat" },
          run: () => {
            actions.openOrFocus(
              {
                kind: "chat",
                conversationId: conv.id,
                title,
              },
              { groupId },
            );
            closeMenu();
          },
        },
        "conversation recent chat",
      );
    }

    return items;
  }, [
    actions,
    agentCliEntries,
    availableBots,
    chatStore.conversations,
    closeMenu,
    collectedFiles,
    contextBot,
    createRowEntries,
    filePickMode,
    groupId,
    isDesktop,
    launchRegistryEntry,
    layout.groups,
    query,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filePickMode, open]);

  const safeActiveIndex = results.length > 0 ? Math.min(activeIndex, results.length - 1) : 0;

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      if (results.length === 0) return;
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % results.length);
      return;
    }
    if (event.key === "ArrowUp") {
      if (results.length === 0) return;
      event.preventDefault();
      setActiveIndex((current) => (current - 1 + results.length) % results.length);
      return;
    }
    if (event.key === "Enter") {
      const selected = results[safeActiveIndex];
      if (!selected) return;
      event.preventDefault();
      selected.run();
      return;
    }
    if (event.key === "Escape") {
      if (filePickMode) {
        event.preventDefault();
        event.stopPropagation();
        setFilePickMode(false);
        return;
      }
      closeMenu(true);
    }
  };

  const canBrowseSystemFile =
    typeof window !== "undefined" && Boolean(window.works?.desktop?.pickFile);

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        tone="panel"
        align="start"
        side="bottom"
        sideOffset={6}
        collisionPadding={8}
        data-new-tab-menu={groupId}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (skipRestoreFocusRef.current) {
            skipRestoreFocusRef.current = false;
            event.preventDefault();
          }
        }}
        className="w-80 space-y-2 border border-border-strong bg-popover p-2 text-footnote text-popover-foreground"
      >
        {/* Lapis 1: Omnibox */}
        <div className="space-y-1.5">
          <input
            ref={inputRef}
            type="text"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={filePickMode ? "Enter file path or name…" : "Search tabs, URL, file, or bot…"}
            aria-label="Search tabs, URL, file, or bot"
            data-new-tab-omnibox=""
            spellCheck={false}
            autoComplete="off"
            className="h-8 w-full rounded-md border border-border-strong bg-surface-2 px-2.5 text-footnote text-foreground placeholder:text-muted-foreground outline-none"
          />
          {filePickMode ? (
            <div
              data-new-tab-file-picker=""
              className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface px-2 py-1.5"
            >
              <span className="flex items-center gap-1.5 text-caption text-muted-foreground">
                <FolderOpen className="icon-sm shrink-0" aria-hidden="true" />
                <span>Type a file path above</span>
              </span>
              <div className="flex items-center gap-1">
                {canBrowseSystemFile ? (
                  <Button
                    type="button"
                    size={24}
                    variant="secondary"
                    onClick={() => void handleBrowseSystemFile()}
                  >
                    Browse…
                  </Button>
                ) : null}
                <UnstyledButton
                  type="button"
                  onClick={() => setFilePickMode(false)}
                  className="inline-flex h-6 items-center gap-1 rounded-sm px-1.5 text-caption text-muted-foreground cursor-pointer hover:bg-surface-2 hover:text-foreground"
                >
                  <ArrowLeft className="icon-sm" aria-hidden="true" />
                  <span>Back</span>
                </UnstyledButton>
              </div>
            </div>
          ) : null}
        </div>

        {/* Lapis 2: Accordion vertikal Create tab yang dapat diatur */}
        {!filePickMode ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <UnstyledButton
                type="button"
                aria-expanded={createOpen}
                data-new-tab-create-toggle=""
                onClick={() =>
                  setCreateOpen((prev) => {
                    const next = !prev;
                    saveCreateAccordionOpen(next);
                    return next;
                  })
                }
                className="inline-flex items-center gap-1 rounded-sm px-1 py-0.5 text-micro uppercase tracking-[0.04em] text-muted-foreground cursor-pointer transition-colors hover:text-foreground"
              >
                {createOpen ? (
                  <ChevronDown className="icon-sm shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronRight className="icon-sm shrink-0" aria-hidden="true" />
                )}
                <span>Create tab</span>
              </UnstyledButton>
              <UnstyledButton
                type="button"
                aria-expanded={customizeOpen}
                data-new-tab-customize-toggle=""
                onClick={() => setCustomizeOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-sm px-1 py-0.5 text-caption text-accent-link cursor-pointer hover:bg-surface-2"
              >
                <Settings className="icon-sm" aria-hidden="true" />
                <span>Customize</span>
              </UnstyledButton>
            </div>

            {customizeOpen ? (
              <div
                data-new-tab-customize-panel=""
                className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-border bg-surface-2 p-2"
              >
                <div className="text-caption text-muted-foreground">
                  Show or hide actions in the Create tab list:
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                  {createRowEntries.map((entry) => (
                    <Checkbox
                      key={entry.id}
                      checked={visibleCreateIds.includes(entry.id)}
                      onChange={() => toggleCreateVisibility(entry.id)}
                      label={
                        <span className="inline-flex items-center gap-1.5 text-footnote text-foreground">
                          <WorkspaceTabIcon {...entry.createDefault({ isDesktop })} className="size-4" />
                          <span>{entry.label}</span>
                        </span>
                      }
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {createOpen ? (
              visibleCreateEntries.length > 0 ? (
                <div data-new-tab-create-row="" className="max-h-36 space-y-0.5 overflow-y-auto">
                  {visibleCreateEntries.map((entry) => (
                    <UnstyledButton
                      key={entry.id}
                      type="button"
                      data-new-tab-create={entry.id}
                      onClick={() => launchRegistryEntry(entry)}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-footnote text-foreground cursor-pointer transition-colors hover:bg-pop-hl"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <WorkspaceTabIcon {...entry.createDefault({ isDesktop })} className="size-4" />
                        <span className="truncate">{entry.label}</span>
                      </span>
                      <span className="shrink-0 rounded-sm bg-surface-2 px-1.5 py-0.5 text-caption text-muted-foreground">
                        {createEntryBadge(entry.kind)}
                      </span>
                    </UnstyledButton>
                  ))}
                </div>
              ) : (
                <p className="px-1 text-caption text-muted-foreground">
                  All quick actions hidden.
                </p>
              )
            ) : null}
          </div>
        ) : null}

        {!filePickMode && agentCliEntries.length > 0 ? (
          <div data-new-tab-agents="" className="space-y-1.5">
            <div className="px-1 text-micro uppercase tracking-[0.04em] text-muted-foreground">Agent (terminal)</div>
            <div className="max-h-36 space-y-0.5 overflow-y-auto">
              {agentCliEntries.map((cli) => (
                <UnstyledButton
                  key={cli.id}
                  type="button"
                  data-new-tab-agent={cli.agentCliId}
                  onClick={() => {
                    actions.openTab(cli.createDefault(), { groupId });
                    closeMenu();
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-footnote text-foreground cursor-pointer transition-colors hover:bg-pop-hl"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <WorkspaceTabIcon kind="terminal" shellId="agent-cli" agentCliId={cli.agentCliId} className="size-4" />
                    <span className="truncate">{cli.label}</span>
                  </span>
                  <span className="shrink-0 rounded-sm bg-surface-2 px-1.5 py-0.5 text-caption text-muted-foreground">CLI</span>
                </UnstyledButton>
              ))}
            </div>
          </div>
        ) : null}

        <div className="-mx-2 h-px bg-border-strong" />

        {/* Lapis 3: Daftar dinamis & peluncur konteks Bot */}
        <div
          role="listbox"
          aria-label="Tab actions and results"
          data-new-tab-list=""
          className="max-h-56 space-y-0.5 overflow-y-auto"
        >
          {results.length > 0 ? (
            results.map((item, idx) => {
              const isSelected = idx === safeActiveIndex;
              return (
                <UnstyledButton
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-active-result={isSelected ? "true" : "false"}
                  data-new-tab-item={item.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => item.run()}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-footnote cursor-pointer transition-colors",
                    isSelected ? "bg-pop-hl text-foreground" : "text-foreground hover:bg-pop-hl",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <WorkspaceTabIcon {...item.iconProps} className="size-4" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span
                      className={cn(
                        "shrink-0 rounded-sm px-1.5 py-0.5 text-caption",
                        item.badgeTone === "accent"
                          ? "bg-info-bg text-info"
                          : "bg-surface-2 text-muted-foreground",
                      )}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </UnstyledButton>
              );
            })
          ) : (
            <div className="px-2 py-2 text-caption text-muted-foreground">
              {filePickMode ? "No suggested files yet." : "No matching results"}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
