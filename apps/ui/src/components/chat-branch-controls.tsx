import { useState } from "react";
import { ChevronLeft, ChevronRight, GitFork, Columns2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ChatBotResponse } from "./chat-bot-response";
import { MessageAttachmentTiles } from "./chat-attachment-tile";
import { ChatBubble } from "./chat-markdown";
import { IconButton } from "./icon-button";
import { useI18n } from "@/lib/i18n";
import { treeSiblings, type ConversationTree, type TreeNode } from "@/lib/chat/tree";
import { clearEditNotice, useEditNotice } from "@/lib/edit-notice";
import { NativeSelect, UnstyledButton } from "@/components/ui/unstyled";
import { buttonVariants } from "@/components/ui/button";

const button =
  "inline-flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-lg px-2 text-footnote text-muted-foreground hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40 disabled:cursor-not-allowed";

export function ChatForkButton({
  messageId,
  disabled,
  onFork,
}: {
  messageId: string;
  disabled: boolean;
  onFork: (id: string) => Promise<boolean>;
}) {
  const { t } = useI18n();
  return (
    <IconButton
      label={t("bot.treeFork")}
      size="md"
      showTooltip
      disabled={disabled}
      onClick={() => void onFork(messageId)}
    >
      <GitFork aria-hidden />
    </IconButton>
  );
}

export function ChatBranchControls({
  tree,
  messageId,
  disabled,
  onSelect,
}: {
  tree: ConversationTree;
  messageId: string;
  disabled: boolean;
  onSelect: (id: string) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [compare, setCompare] = useState(false);
  const editedFrom = useEditNotice();
  const siblings = treeSiblings(tree, messageId);
  const index = siblings.findIndex((node) => node.id === messageId);
  if (index < 0 || siblings.length <= 1) return null;
  const version = t("bot.treeVersion", { n: index + 1, total: siblings.length });
  // Catatan hanya di versi hasil suntingan: versi lamanya masih ada di sibling dan bukan versi yang sedang tampil.
  const showEditNote =
    siblings[index].role === "user" && editedFrom !== null && editedFrom !== messageId && siblings.some((node) => node.id === editedFrom);
  return (
    <div
      className={`flex flex-wrap items-center gap-1 ${siblings[index].role === "user" ? "justify-end" : ""}`}
    >
      {showEditNote ? (
        <div
          role="status"
          className="mb-1 flex w-full flex-wrap items-center justify-end gap-2 rounded-lg border border-border bg-surface-2/50 px-3 py-2 text-footnote text-foreground"
        >
          <span>{t("bot.treeEditedNote")}</span>
          <UnstyledButton
            type="button"
            className={button}
            disabled={disabled}
            onClick={async () => {
              if (await onSelect(editedFrom)) clearEditNotice();
            }}
          >
            {t("bot.treeUndoEdit")}
          </UnstyledButton>
          <UnstyledButton type="button" className={button} onClick={clearEditNotice} aria-label={t("common.close")}>
            ×
          </UnstyledButton>
        </div>
      ) : null}
      <UnstyledButton
        type="button"
        className={button}
        disabled={disabled || index === 0}
        aria-label={t("bot.treePrevious")}
        onClick={() => void onSelect(siblings[index - 1].id)}
      >
        <ChevronLeft className="size-4" aria-hidden />
      </UnstyledButton>
      <span
        className="text-footnote tabular-nums text-muted-foreground"
        aria-live="polite"
        aria-atomic="true"
      >
        {version}
      </span>
      <UnstyledButton
        type="button"
        className={button}
        disabled={disabled || index === siblings.length - 1}
        aria-label={t("bot.treeNext")}
        onClick={() => void onSelect(siblings[index + 1].id)}
      >
        <ChevronRight className="size-4" aria-hidden />
      </UnstyledButton>
      <UnstyledButton
        type="button"
        className={button}
        disabled={disabled}
        onClick={() => setCompare(true)}
      >
        <Columns2 className="size-4" aria-hidden />
        {t("bot.treeCompare")}
      </UnstyledButton>
      {compare && (
        <ChatBranchComparison
          siblings={siblings}
          initialId={messageId}
          open={compare}
          onOpenChange={setCompare}
          disabled={disabled}
          onSelect={onSelect}
        />
      )}
    </div>
  );
}

function CompareMessage({ node }: { node: TreeNode }) {
  return (
    <div className="min-w-0 overflow-hidden break-words">
      <MessageAttachmentTiles attachments={node.attachments} fileNames={node.fileNames} />
      {node.role === "user" ? (
        <ChatBubble role="user">{node.text}</ChatBubble>
      ) : (
        <ChatBotResponse
          message={node}
          pending={false}
          canRetry={false}
          onRetry={async () => false}
          onSend={() => {}}
          onOpenPanel={() => {}}
          onRespondToAction={async () => ({ ok: false })}
        />
      )}
    </div>
  );
}

export function ChatBranchComparison({
  siblings,
  initialId,
  open,
  onOpenChange,
  disabled,
  onSelect,
}: {
  siblings: TreeNode[];
  initialId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled: boolean;
  onSelect: (id: string) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [left, setLeft] = useState(initialId);
  const [right, setRight] = useState(
    siblings.find((node) => node.id !== initialId)?.id ?? initialId,
  );
  const [tab, setTab] = useState<"left" | "right">("left");
  const columns = [
    { side: "left" as const, id: left, change: setLeft, label: t("bot.treeLeft") },
    { side: "right" as const, id: right, change: setRight, label: t("bot.treeRight") },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] max-w-5xl overflow-y-auto rounded-xl p-4 sm:p-6">
        <DialogTitle>{t("bot.treeCompare")}</DialogTitle>
        <DialogDescription>{t("bot.treeCompareNote")}</DialogDescription>
        <div className="flex gap-2 sm:hidden" role="tablist" aria-label={t("bot.treeCompare")}>
          {columns.map((column) => (
            <UnstyledButton
              key={column.side}
              id={`branch-tab-${column.side}`}
              type="button"
              role="tab"
              aria-selected={tab === column.side}
              aria-controls={`branch-panel-${column.side}`}
              tabIndex={tab === column.side ? 0 : -1}
              className={`${button} flex-1 ${tab === column.side ? "bg-surface-2 text-foreground" : ""}`}
              onClick={() => setTab(column.side)}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                  event.preventDefault();
                  const next = column.side === "left" ? "right" : "left";
                  setTab(next);
                  document.getElementById(`branch-tab-${next}`)?.focus();
                }
              }}
            >
              {column.label}
            </UnstyledButton>
          ))}
        </div>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {columns.map((column) => {
            const node = siblings.find((item) => item.id === column.id) ?? siblings[0];
            return (
              <section
                role="tabpanel"
                aria-labelledby={`branch-tab-${column.side}`}
                key={column.side}
                id={`branch-panel-${column.side}`}
                aria-label={column.label}
                className={`min-w-0 space-y-3 rounded-lg border border-border p-3 ${tab !== column.side ? "hidden sm:block" : ""}`}
              >
                <label className="block space-y-1 text-body">
                  <span>{column.label}</span>
                  <NativeSelect
                    aria-label={column.label}
                    value={column.id}
                    onChange={(event) => column.change(event.target.value)}
                    className="input-field min-h-10 w-full"
                  >
                    {siblings.map((item, index) => (
                      <option key={item.id} value={item.id}>
                        {t("bot.treeVersion", { n: index + 1, total: siblings.length })}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <CompareMessage node={node} />
                <UnstyledButton
                  type="button"
                  disabled={disabled}
                  className={buttonVariants({ variant: "secondary", size: "sm", className: "min-h-10 w-full" })}
                  onClick={async () => {
                    if (await onSelect(node.id)) onOpenChange(false);
                  }}
                >
                  {t("bot.treeUse")}
                </UnstyledButton>
              </section>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
