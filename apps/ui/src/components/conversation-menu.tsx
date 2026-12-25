import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive, ArrowDownToLine, Bookmark, Coffee, Download, Folder, GitFork, Globe, ListChecks, MessageSquare, Lightbulb, Minimize2, MoreHorizontal, Pencil, Play, ShieldCheck, SquareTerminal, Target, VenetianMask } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { ChatExportDialog } from "@/components/chat-export-dialog";
import { PromptDialog } from "@/components/ui/prompt-dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Switch } from "@/components/ui/switch";
import { apiJson, showBrowser } from "@/lib/api";
import { hasProjectSettings, openFolderTrust, useProjectTrust } from "@/lib/folder-trust";
import type { ConversationExportFormat } from "@/lib/chat-export";
import { describeError } from "@/lib/describe-error";
import { useMarginExplain, writeMarginExplain } from "@/lib/margin-explain";
import { notify } from "@/lib/notify";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemText,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type ConversationMenuProps = {
  /** Percakapan tersimpan; `null` (landing atau incognito) menonaktifkan item yang butuh percakapan. */
  conversation: { id: string; title: string | null; updated_at: string; archived: boolean } | null;
  onBackgroundTasks?: () => void;
  onPlan: () => void;
  onSetGoal: (text: string) => void;
  onRename: (title: string) => void;
  onArchive: () => void;
  /** Tidak diberikan = dinonaktifkan (tidak ada pesan, atau sedang berjalan). */
  onFork?: () => void;
  /** Tidak diberikan = dinonaktifkan (landing atau incognito). */
  onSideChat?: () => void;
  /** Ringkas percakapan (`/compact`). Tidak diberikan = dinonaktifkan. */
  onCompact?: () => void;
  /** Pindahkan giliran yang sedang berjalan ke latar (5.7c). Tidak diberikan = dinonaktifkan dengan tooltip. */
  onRunInBackground?: () => void;
  /** Unduh percakapan dalam format terpilih. Tidak diberikan = dinonaktifkan. */
  onExport?: (format: ConversationExportFormat) => Promise<void> | void;
  /** Mulai atau tinggalkan incognito chat (pindah dari menu New chat di sidebar, G1). Tidak diberikan = item tidak tampil. */
  onIncognito?: () => void;
  incognito?: boolean;
  /** Buka daftar Chapters (7.7). Tidak diberikan = item tidak tampil; diberikan tapi tanpa chapter = dinonaktifkan. */
  onChapters?: () => void;
  hasChapters?: boolean;
};

/** Pembaca pilihan "Keep computer awake" (Electron saja; di browser biasa item tidak muncul). */
function useKeepAwake() {
  const bridge = typeof window === "undefined" ? undefined : window.works?.desktop;
  const [value, setValue] = useState<boolean | null>(null);
  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    void bridge.getSettings().then((view) => !cancelled && setValue(view.settings.keepAwake));
    return () => {
      cancelled = true;
    };
  }, [bridge]);
  const toggle = (next: boolean) => {
    if (!bridge) return;
    setValue(next);
    void bridge.setSettings({ keepAwake: next }).then((view) => setValue(view.settings.keepAwake));
  };
  return bridge ? { value: value ?? false, toggle } : null;
}

/** Menu ⋯ di toolbar chat (14b.5g, 5.7): urutan dan isi mengikuti mockup side-chat. Item Chapters (7.7) tampil bila `onChapters` diberikan. */
export function ConversationMenu({ conversation, onBackgroundTasks, onPlan, onSetGoal, onRename, onArchive, onFork, onSideChat, onCompact, onRunInBackground, onExport, onIncognito, incognito = false, onChapters, hasChapters = false }: ConversationMenuProps) {
  const [dialog, setDialog] = useState<"rename" | "goal" | "export" | null>(null);
  const keepAwake = useKeepAwake();
  const marginExplain = useMarginExplain();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hasConversation = Boolean(conversation);
  const conversationId = conversation?.id ?? null;
  const bridge = typeof window === "undefined" ? undefined : window.works?.desktop;
  const folder =
    useQuery({
      queryKey: ["work-folder", conversationId],
      queryFn: () => apiJson<{ work_folder: string | null }>(`/api/conversations/${encodeURIComponent(conversationId as string)}/work-folder`),
      enabled: Boolean(conversationId),
      retry: false,
    }).data?.work_folder ?? "";
  const canOpen = Boolean(bridge);
  const trustable = hasProjectSettings(useProjectTrust(conversationId));
  const runDesktopAction = (failed: string, action: (path?: string) => Promise<unknown>) => async () => {
    if (!canOpen) return;
    try {
      const result = await action(folder || undefined);
      if (typeof result === "string" && result) notify.error(`${failed} ${result}`);
    } catch (error) {
      notify.error(describeError(error).title || failed, { cause: error });
    }
  };
  return (
    <>
      <TooltipProvider>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton ref={triggerRef} label="Chat actions" size={28} showTooltip>
            <MoreHorizontal aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" wide>
          {/* KT-5, C-03: 13 butir tetap di menu utama (sakelar Margin Explain ikut grup sakelar, 30.8b); kelompok dipisah garis. */}
          <DropdownMenuItem disabled={!onSideChat} onSelect={() => onSideChat?.()}>
            <MessageSquare aria-hidden="true" />
            Side chat
            <DropdownMenuShortcut>Ctrl+;</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!onBackgroundTasks} onSelect={() => onBackgroundTasks?.()}>
            <Play aria-hidden="true" />
            Background tasks
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onPlan}>
            <ListChecks aria-hidden="true" />
            Plan
          </DropdownMenuItem>
          {onChapters ? (
            <DropdownMenuItem disabled={!hasChapters} onSelect={onChapters}>
              <Bookmark aria-hidden="true" />
              Chapters
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem disabled={!hasConversation} onSelect={() => setDialog("goal")}>
            <Target aria-hidden="true" />
            Set goal
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <Tooltip open={onRunInBackground ? false : undefined}>
            <TooltipTrigger asChild>
              <span>
                <DropdownMenuItem disabled={!onRunInBackground} onSelect={() => onRunInBackground?.()}>
                  <ArrowDownToLine aria-hidden="true" />
                  Run in background
                </DropdownMenuItem>
              </span>
            </TooltipTrigger>
            <TooltipContent side="left">Only available while a reply is running in this chat.</TooltipContent>
          </Tooltip>
          <DropdownMenuItem disabled={!onCompact} onSelect={() => onCompact?.()}>
            <Minimize2 aria-hidden="true" />
            Shorten history
          </DropdownMenuItem>
          {keepAwake ? (
            // Baris = menuitemcheckbox; Switch hanya penanda visual (klik baris yang mengubahnya, menu tetap terbuka).
            <DropdownMenuItem role="menuitemcheckbox" aria-checked={keepAwake.value} onSelect={(event) => { event.preventDefault(); keepAwake.toggle(!keepAwake.value); }}>
              <Coffee aria-hidden="true" />
              <DropdownMenuItemText description="Only while this chat runs">Keep computer awake</DropdownMenuItemText>
              <Switch size="sm" checked={keepAwake.value} onCheckedChange={() => {}} tabIndex={-1} aria-hidden="true" className="pointer-events-none" />
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem role="menuitemcheckbox" aria-checked={marginExplain} onSelect={(event) => { event.preventDefault(); writeMarginExplain(!marginExplain); }}>
            <Lightbulb aria-hidden="true" />
            <DropdownMenuItemText description="Notes beside the text">Margin explain</DropdownMenuItemText>
            <Switch size="sm" checked={marginExplain} onCheckedChange={() => {}} tabIndex={-1} aria-hidden="true" className="pointer-events-none" />
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!onExport} onSelect={() => setDialog("export")}>
            <Download aria-hidden="true" />
            Export
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasConversation} onSelect={() => setDialog("rename")}>
            <Pencil aria-hidden="true" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!onFork} onSelect={() => onFork?.()}>
            <GitFork aria-hidden="true" />
            Branch from here
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasConversation} onSelect={onArchive}>
            <Archive aria-hidden="true" />
            Archive
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {/* Show browser dan Open terminal bersifat sementara hingga tab terminal (Fase 34.5) dan Works Browser (Fase 34.8) aktif; Open work folder tetap membuka File Explorer OS. */}
          <DropdownMenuItem onSelect={() => void showBrowser().catch((error) => notify.error("Could not show the browser.", { cause: error }))}>
            <Globe aria-hidden="true" />
            Show browser
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!canOpen} onSelect={() => void runDesktopAction("Could not open the folder.", (path) => bridge!.openFolder(path))()}>
            <Folder aria-hidden="true" />
            {folder ? "Open work folder" : "Open home folder"}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!canOpen} onSelect={() => void runDesktopAction("Could not open the terminal.", (path) => bridge!.openTerminal(path))()}>
            <SquareTerminal aria-hidden="true" />
            {folder ? "Open terminal" : "Open terminal in home"}
          </DropdownMenuItem>
          {trustable ? (
            <DropdownMenuItem onSelect={() => openFolderTrust(conversationId as string, triggerRef.current)}>
              <ShieldCheck aria-hidden="true" />
              Folder trust…
            </DropdownMenuItem>
          ) : null}
          {onIncognito ? <DropdownMenuSeparator /> : null}
          {onIncognito ? (
            <DropdownMenuItem onSelect={onIncognito}>
              <VenetianMask aria-hidden="true" />
              {incognito ? "Leave incognito chat" : "New incognito chat"}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      </TooltipProvider>
      <PromptDialog
        open={dialog === "rename"}
        title="Rename conversation"
        label="Title"
        initialValue={conversation?.title ?? ""}
        confirmLabel="Rename"
        returnFocusTo={triggerRef}
        onSubmit={(title) => {
          setDialog(null);
          onRename(title);
        }}
        onCancel={() => setDialog(null)}
      />
      <ChatExportDialog
        open={dialog === "export"}
        onOpenChange={(open) => !open && setDialog(null)}
        conversationId={conversation?.id ?? null}
        title={conversation?.title ?? null}
        onReturnFocus={() => triggerRef.current?.focus()}
      />
      <PromptDialog
        open={dialog === "goal"}
        title="Set a goal"
        description="Works keeps working on this goal across turns until it is done."
        label="Goal"
        confirmLabel="Set goal"
        returnFocusTo={triggerRef}
        onSubmit={(text) => {
          setDialog(null);
          onSetGoal(text);
        }}
        onCancel={() => setDialog(null)}
      />
    </>
  );
}
