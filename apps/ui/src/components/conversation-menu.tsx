import { useEffect, useRef, useState } from "react";
import { Archive, BookOpen, ChevronsDownUp, EyeOff, ChevronsUpDown, GitFork, ListTodo, MessageCircleMore, MoreHorizontal, Pencil, Power, Target, Workflow } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { PromptDialog } from "@/components/ui/prompt-dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type ConversationMenuProps = {
  /** Percakapan tersimpan; `null` (landing atau incognito) menonaktifkan item yang butuh percakapan. */
  conversation: { id: string; title: string | null; updated_at: string; archived: boolean } | null;
  onBackgroundTasks: () => void;
  onPlan: () => void;
  onSetGoal: (text: string) => void;
  onRename: (title: string) => void;
  onArchive: () => void;
  /** Tidak diberikan = dinonaktifkan (tidak ada pesan, atau sedang berjalan). */
  onFork?: () => void;
  onReadingMode?: () => void;
  /** Tidak diberikan = dinonaktifkan (landing atau incognito). */
  onSideChat?: () => void;
  /** Collapse all / Expand all aktivitas (N14b-28). Tidak diberikan atau `hasActivity` false = dinonaktifkan. */
  onCollapseActivity?: () => void;
  onExpandActivity?: () => void;
  hasActivity?: boolean;
  /** Mulai atau tinggalkan incognito chat (pindah dari menu New chat di sidebar, G1). Tidak diberikan = item tidak tampil. */
  onIncognito?: () => void;
  incognito?: boolean;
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

/** Menu ⋯ di toolbar chat (14b.5g): tindakan percakapan yang jarang dipakai, termasuk Collapse all / Expand all aktivitas (N14b-28). */
export function ConversationMenu({ conversation, onBackgroundTasks, onPlan, onSetGoal, onRename, onArchive, onFork, onReadingMode, onSideChat, onCollapseActivity, onExpandActivity, hasActivity = false, onIncognito, incognito = false }: ConversationMenuProps) {
  const [dialog, setDialog] = useState<"rename" | "goal" | null>(null);
  const keepAwake = useKeepAwake();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hasConversation = Boolean(conversation);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton ref={triggerRef} label="More actions" size="sm" showTooltip>
            <MoreHorizontal aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[13rem] rounded-xl p-1.5 shadow-popover">
          <DropdownMenuItem disabled={!onSideChat} onSelect={() => onSideChat?.()} className="gap-2 rounded-lg">
            <MessageCircleMore className="icon-md" aria-hidden="true" />
            Side chat
            <DropdownMenuShortcut>Ctrl+;</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onBackgroundTasks} className="gap-2 rounded-lg">
            <Workflow className="icon-md" aria-hidden="true" />
            Background tasks
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onPlan} className="gap-2 rounded-lg">
            <ListTodo className="icon-md" aria-hidden="true" />
            Plan mode
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasConversation} onSelect={() => setDialog("goal")} className="gap-2 rounded-lg">
            <Target className="icon-md" aria-hidden="true" />
            Set goal…
          </DropdownMenuItem>
          {keepAwake ? (
            <DropdownMenuCheckboxItem checked={keepAwake.value} onCheckedChange={keepAwake.toggle} className="gap-2 rounded-lg">
              <Power className="icon-md" aria-hidden="true" />
              Keep computer awake
            </DropdownMenuCheckboxItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!hasConversation} onSelect={() => setDialog("rename")} className="gap-2 rounded-lg">
            <Pencil className="icon-md" aria-hidden="true" />
            Rename…
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!onFork} onSelect={() => onFork?.()} className="gap-2 rounded-lg">
            <GitFork className="icon-md" aria-hidden="true" />
            Fork conversation
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasConversation} onSelect={onArchive} className="gap-2 rounded-lg">
            <Archive className="icon-md" aria-hidden="true" />
            Archive
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!onReadingMode} onSelect={() => onReadingMode?.()} className="gap-2 rounded-lg">
            <BookOpen className="icon-md" aria-hidden="true" />
            Reading mode
          </DropdownMenuItem>
          {onIncognito ? (
            <DropdownMenuItem onSelect={onIncognito} className="gap-2 rounded-lg">
              <EyeOff className="icon-md" aria-hidden="true" />
              {incognito ? "Leave incognito chat" : "New incognito chat"}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!hasActivity || !onCollapseActivity} onSelect={() => onCollapseActivity?.()} className="gap-2 rounded-lg">
            <ChevronsDownUp className="icon-md" aria-hidden="true" />
            Collapse all activity
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasActivity || !onExpandActivity} onSelect={() => onExpandActivity?.()} className="gap-2 rounded-lg">
            <ChevronsUpDown className="icon-md" aria-hidden="true" />
            Expand all activity
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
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
