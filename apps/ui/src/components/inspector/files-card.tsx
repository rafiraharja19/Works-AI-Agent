import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, BarChart3, ChevronDown, ChevronUp, CircleHelp, CookingPot, Download, FileText, ImageIcon, ListChecks, Loader2, MapPin, Monitor, MoreHorizontal, Network, Scale, Sparkles, Table2, Files, type LucideIcon } from "lucide-react";
import { artifactTypeLabel } from "@/components/chat-artifact-card";
import { FileTypeIcon } from "@/components/file-type-icon";
import { InspectorCard } from "@/components/inspector/session-rail";
import { checkpointBaseName, findMatchingFileArtifact, openCheckpointInPreview } from "@/lib/checkpoint-preview";
import { checkpointsApi, type CheckpointFile } from "@/lib/checkpoints-api";
import { formatBytes } from "@/lib/compress";
import { downloadChatFile } from "@/lib/conversations";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSaveFile } from "@/lib/files/use-save-file";
import { isArtifactPreview, openFilePreview, useFilePreview, type ArtifactEntry } from "@/lib/file-preview";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/lib/chat-store";
import { UnstyledButton } from "@/components/ui/unstyled";

type UploadedItem = {
  key: string;
  messageId: string;
  name: string;
  mimeType?: string | null;
  size?: number;
  fileId?: string;
};

const ARTIFACT_ICONS = {
  document: FileText,
  table: Table2,
  diagram: Network,
  image: ImageIcon,
  chart: BarChart3,
  "parametric-chart": BarChart3,
  "web-app": Monitor,
  quiz: CircleHelp,
  carousel: ListChecks,
  "recommendation-carousel": ListChecks,
  "featured-card": Sparkles,
  "comparison-card": Scale,
  "options-card": ListChecks,
  recipe: CookingPot,
  "kpi-card": BarChart3,
  progress: Activity,
  status: Activity,
} as const;

/** Kartu Files di Session rail (14b.5e): berkas yang diunggah, hasil agent, dan pesan yang sedang berjalan. Pratinjau berkas dibuka sebagai sheet kanan lewat `openFilePreview`. */
/** Gambar/audio buatan agen (`ai-generated/`) tampil inline di chat, bukan di kartu Files (6.1: kartu Output dihapus). */
export function isOutputFile(entry: ArtifactEntry): boolean {
  const path = entry.artifact.storage_path;
  return typeof path === "string" && path.startsWith("ai-generated/");
}

type RowAction = { label: string; icon: LucideIcon; run: () => void | Promise<void> };

/** Baris `.li` 24px (6.4): klik = aksi utama; ⋯ saat hover/fokus, klik kanan, dan Shift+F10 membuka menu yang sama (6.4a varian C). */
function FileRow({
  icon: Icon,
  iconNode,
  name,
  meta,
  active,
  onPrimary,
  actions,
  menuLabel,
}: {
  icon?: LucideIcon;
  iconNode?: ReactNode;
  name: string;
  meta?: string;
  active?: boolean;
  onPrimary?: () => void;
  actions: RowAction[];
  menuLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const body = (
    <>
      {iconNode ?? (Icon ? <Icon className="icon-sm shrink-0 text-muted-foreground" aria-hidden="true" /> : null)}
      <span className="min-w-0 flex-1 truncate text-footnote text-foreground">{name}</span>
    </>
  );
  return (
    <div
      onContextMenu={(event) => {
        if (actions.length === 0) return;
        event.preventDefault();
        setOpen(true);
      }}
      className={cn(
        "group -mx-1 flex h-6 items-center gap-2 rounded-md px-1 transition-colors hover:bg-surface focus-within:bg-surface",
        active && "bg-accent/10",
      )}
    >
      {onPrimary ? (
        <UnstyledButton type="button" onClick={onPrimary} className="flex h-6 min-w-0 flex-1 items-center gap-2 text-left">
          {body}
        </UnstyledButton>
      ) : (
        <div className="flex h-6 min-w-0 flex-1 items-center gap-2">{body}</div>
      )}
      {meta && (
        <span className={cn("shrink-0 text-footnote tabular-nums text-muted-foreground", actions.length > 0 && "group-hover:hidden group-focus-within:hidden", open && "hidden")}>
          {meta}
        </span>
      )}
      {actions.length > 0 && (
        <DropdownMenu open={open} onOpenChange={setOpen}>
          <DropdownMenuTrigger asChild>
            <UnstyledButton
              type="button"
              aria-label={menuLabel}
              className={cn(
                "hidden size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-surface-2 hover:text-foreground group-hover:inline-flex group-focus-within:inline-flex",
                open && "inline-flex bg-surface-2 text-foreground",
                !meta && "ml-auto",
              )}
            >
              <MoreHorizontal className="icon-sm" aria-hidden="true" />
            </UnstyledButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {actions.map(({ label, icon: ActionIcon, run }) => (
              <DropdownMenuItem key={label} onSelect={() => void run()}>
                <ActionIcon className="icon-md" aria-hidden="true" />
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

export function FilesCard({
  conversationId = null,
  pending = false,
  messages,
  entries,
  onOpenArtifact,
  onJumpToMessage,
}: {
  conversationId?: string | null;
  pending?: boolean;
  messages: ChatMessage[];
  entries: ArtifactEntry[];
  onOpenArtifact: (entryId: string) => void;
  onJumpToMessage?: (messageId: string) => void;
}) {
  const activePreview = useFilePreview();
  const checkpointsQuery = useQuery({
    queryKey: ["checkpoints", conversationId],
    queryFn: () => checkpointsApi.list(conversationId as string),
    enabled: Boolean(conversationId),
    refetchInterval: pending ? 5000 : false,
  });
  const { refetch } = checkpointsQuery;
  useEffect(() => {
    if (!pending && conversationId) void refetch();
  }, [pending, conversationId, refetch]);

  // 25c.5 (no. 6, mockup T6): berkas buatan AI dari checkpoints (`existed=false`), deduplikasi terbaru per path.
  const createdFiles: CheckpointFile[] = [];
  const seenCreatedPaths = new Set<string>();
  for (const turn of checkpointsQuery.data ?? []) {
    for (const file of turn.files) {
      if (file.existed || file.status === "unchanged") continue;
      if (seenCreatedPaths.has(file.path)) continue;
      seenCreatedPaths.add(file.path);
      createdFiles.push(file);
    }
  }

  const uploaded = messages.flatMap((message): UploadedItem[] => {
    if (message.role !== "user") return [];
    if (message.attachments?.length) {
      return message.attachments.map((attachment, index) => ({
        key: `${message.id}-${index}`,
        messageId: message.id,
        name: attachment.name,
        mimeType: attachment.mimeType,
        size: attachment.size,
        fileId: attachment.fileId,
      }));
    }
    return (message.fileNames ?? []).map((name, index) => ({
      key: `${message.id}-n${index}`,
      messageId: message.id,
      name,
    }));
  });
  const generated = entries.filter((entry) => entry.artifact.type !== "action" && !isOutputFile(entry));
  const inProgress = messages.filter(
    (message) => message.role === "bot" && message.streaming === true,
  );
  const [collapsed, setCollapsed] = useState({
    progress: false,
    uploaded: false,
    generated: false,
  });
  const toggleSection = (key: keyof typeof collapsed) =>
    setCollapsed((previous) => ({ ...previous, [key]: !previous[key] }));

  const { save } = useSaveFile();
  const preview = (item: UploadedItem) => {
    if (!item.fileId) return;
    openFilePreview({
      fileId: item.fileId,
      name: item.name,
      mimeType: item.mimeType,
      sizeBytes: item.size,
    });
  };
  const chatFileBlob = (fileId: string) => async () => {
    const result = await downloadChatFile(fileId);
    if ("blob" in result) return result.blob;
    throw new Error(result.error);
  };
  const sectionHeader = (label: string, count: number, key: keyof typeof collapsed) => (
    <UnstyledButton
      type="button"
      onClick={() => toggleSection(key)}
      aria-expanded={!collapsed[key]}
      className="flex min-h-8 w-full items-center justify-between rounded-lg px-2 text-footnote font-semibold text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground "
    >
      <span>{`${label} (${count})`}</span>
      {collapsed[key] ? (
        <ChevronDown className="icon-sm" aria-hidden="true" />
      ) : (
        <ChevronUp className="icon-sm" aria-hidden="true" />
      )}
    </UnstyledButton>
  );
  const createdCount = createdFiles.length + generated.length;
  const hasItems = inProgress.length > 0 || uploaded.length > 0 || createdCount > 0;
  // C-05: kartu kosong disembunyikan.
  if (!hasItems) return null;

  return (
    <InspectorCard title="Files" icon={Files} summary={uploaded.length + createdCount > 0 ? String(uploaded.length + createdCount) : undefined}>
      <div className="space-y-2">
        {inProgress.length > 0 && (
          <section>
            {sectionHeader("Processing", inProgress.length, "progress")}
            {!collapsed.progress && (
              <div>
                {inProgress.map((message, index) => (
                  <FileRow
                    key={message.id}
                    icon={Loader2}
                    name={`Message ${index + 1}: ${message.text || "Message without text"}`}
                    onPrimary={() => onJumpToMessage?.(message.id)}
                    actions={[]}
                    menuLabel=""
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {createdCount > 0 && (
          <section>
            {sectionHeader("Created by AI", createdCount, "generated")}
            {!collapsed.generated && (
              <div>
                {createdFiles.map((file) => {
                  const name = checkpointBaseName(file.path);
                  const match = findMatchingFileArtifact(entries, file.path);
                  const sizeValue = match?.sizeBytes ?? (file.size > 0 ? file.size : null);
                  const active = Boolean(
                    activePreview &&
                      (match?.storagePath
                        ? !isArtifactPreview(activePreview) && activePreview.storagePath === match.storagePath
                        : isArtifactPreview(activePreview) && activePreview.artifact.title === name),
                  );
                  return (
                    <FileRow
                      key={`cp-${file.id}`}
                      iconNode={<FileTypeIcon name={name} mimeType={match?.mimeType} className="size-4 shrink-0" />}
                      name={name}
                      meta={sizeValue ? formatBytes(sizeValue) : undefined}
                      active={active}
                      onPrimary={() => void openCheckpointInPreview(file, { entries })}
                      actions={[]}
                      menuLabel=""
                    />
                  );
                })}
                {generated.map((entry) => {
                  const type = typeof entry.artifact.type === "string" ? entry.artifact.type : "";
                  const label = artifactTypeLabel(type);
                  const title =
                    typeof entry.artifact.title === "string" && entry.artifact.title
                      ? entry.artifact.title
                      : label;
                  const ArtifactIcon =
                    ARTIFACT_ICONS[type as keyof typeof ARTIFACT_ICONS] ?? FileText;
                  return (
                    <FileRow
                      key={entry.id}
                      icon={ArtifactIcon}
                      name={title}
                      meta={label}
                      onPrimary={() => onOpenArtifact(entry.id)}
                      actions={[{ label: "Jump to message", icon: MapPin, run: () => onJumpToMessage?.(entry.messageId) }]}
                      menuLabel="File actions"
                    />
                  );
                })}
              </div>
            )}
          </section>
        )}

        {uploaded.length > 0 && (
          <section>
            {sectionHeader("Uploaded", uploaded.length, "uploaded")}
            {!collapsed.uploaded && (
              <div>
                {uploaded.map((item) => {
                  const actions: RowAction[] = [];
                  if (item.fileId) {
                    const fileId = item.fileId;
                    actions.push({ label: "Download file", icon: Download, run: () => void save(chatFileBlob(fileId), item.name, "local") });
                  }
                  actions.push({ label: "Jump to message", icon: MapPin, run: () => onJumpToMessage?.(item.messageId) });
                  return (
                    <FileRow
                      key={item.key}
                      iconNode={<FileTypeIcon name={item.name} mimeType={item.mimeType} className="size-4 shrink-0" />}
                      name={item.name}
                      meta={item.size ? formatBytes(item.size) : undefined}
                      active={Boolean(item.fileId && activePreview && !isArtifactPreview(activePreview) && activePreview.fileId === item.fileId)}
                      onPrimary={item.fileId ? () => preview(item) : undefined}
                      actions={actions}
                      menuLabel="File actions"
                    />
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </InspectorCard>
  );
}
