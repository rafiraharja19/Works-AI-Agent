import { useState } from "react";
import { Activity, BarChart3, ChevronDown, ChevronUp, CircleHelp, CookingPot, Download, FileCode, FileText, ImageIcon, ListChecks, Loader2, MapPin, Monitor, MoreHorizontal, Network, Scale, Sparkles, Table2, Files, type LucideIcon } from "lucide-react";
import { artifactTypeLabel } from "@/components/chat-artifact-card";
import type { ArtifactEntry } from "@/components/chat-artifact-panel";
import { InspectorCard } from "@/components/inspector/session-rail";
import { formatBytes } from "@/lib/compress";
import { downloadChatFile } from "@/lib/conversations";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSaveFile } from "@/lib/files/use-save-file";
import { openFilePreview, useFilePreview } from "@/lib/file-preview";
import { useI18n } from "@/lib/i18n";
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

const CODE_EXT = /\.(py|js|jsx|ts|tsx|json|html|css|md|yml|yaml|sh|sql|xml|csv)$/i;
function uploadedIcon(name: string, mimeType?: string | null): LucideIcon {
  if (mimeType?.startsWith("image/")) return ImageIcon;
  return CODE_EXT.test(name) ? FileCode : FileText;
}

type RowAction = { label: string; icon: LucideIcon; run: () => void | Promise<void> };

/** Baris `.li` 24px (6.4): klik = aksi utama; ⋯ saat hover/fokus, klik kanan, dan Shift+F10 membuka menu yang sama (6.4a varian C). */
function FileRow({
  icon: Icon,
  name,
  meta,
  active,
  onPrimary,
  actions,
  menuLabel,
}: {
  icon: LucideIcon;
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
      <Icon className="icon-sm shrink-0 text-muted-foreground" aria-hidden="true" />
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
  messages,
  entries,
  onOpenArtifact,
  onJumpToMessage,
}: {
  messages: ChatMessage[];
  entries: ArtifactEntry[];
  onOpenArtifact: (entryId: string) => void;
  onJumpToMessage?: (messageId: string) => void;
}) {
  const { t } = useI18n();
  const activePreview = useFilePreview();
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
    openFilePreview({ fileId: item.fileId, name: item.name, mimeType: item.mimeType });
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
      <span>{t("bot.filesGroupWithCount", { label, count })}</span>
      {collapsed[key] ? (
        <ChevronDown className="icon-sm" aria-hidden="true" />
      ) : (
        <ChevronUp className="icon-sm" aria-hidden="true" />
      )}
    </UnstyledButton>
  );
  const hasItems = inProgress.length > 0 || uploaded.length > 0 || generated.length > 0;

  return (
    <InspectorCard title="Files" icon={Files} summary={uploaded.length + generated.length > 0 ? String(uploaded.length + generated.length) : undefined}>
      <div className="space-y-2">
        {!hasItems && (
          <p className="px-3 py-4 text-center text-footnote text-muted-foreground">
            {t("bot.filesPanelEmpty")}
          </p>
        )}

        {inProgress.length > 0 && (
          <section>
            {sectionHeader(t("bot.filesGroupProgress"), inProgress.length, "progress")}
            {!collapsed.progress && (
              <div>
                {inProgress.map((message, index) => (
                  <FileRow
                    key={message.id}
                    icon={Loader2}
                    name={t("bot.filesProgressMessage", { number: index + 1, message: message.text || t("bot.filesProgressNoText") })}
                    onPrimary={() => onJumpToMessage?.(message.id)}
                    actions={[]}
                    menuLabel=""
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {uploaded.length > 0 && (
          <section>
            {sectionHeader(t("bot.filesGroupUploaded"), uploaded.length, "uploaded")}
            {!collapsed.uploaded && (
              <div>
                {uploaded.map((item) => {
                  const actions: RowAction[] = [];
                  if (item.fileId) {
                    const fileId = item.fileId;
                    actions.push({ label: t("bot.previewDownload"), icon: Download, run: () => void save(chatFileBlob(fileId), item.name, "local") });
                  }
                  actions.push({ label: t("bot.artifactJumpToMessage"), icon: MapPin, run: () => onJumpToMessage?.(item.messageId) });
                  return (
                    <FileRow
                      key={item.key}
                      icon={uploadedIcon(item.name, item.mimeType)}
                      name={item.name}
                      meta={item.size ? formatBytes(item.size) : undefined}
                      active={Boolean(item.fileId && activePreview?.fileId === item.fileId)}
                      onPrimary={item.fileId ? () => preview(item) : undefined}
                      actions={actions}
                      menuLabel={t("bot.filesMoreActions")}
                    />
                  );
                })}
              </div>
            )}
          </section>
        )}

        {generated.length > 0 && (
          <section>
            {sectionHeader(t("bot.filesGroupGenerated"), generated.length, "generated")}
            {!collapsed.generated && (
              <div>
                {generated.map((entry) => {
                  const type = typeof entry.artifact.type === "string" ? entry.artifact.type : "";
                  const label = artifactTypeLabel(type, t);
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
                      actions={[{ label: t("bot.artifactJumpToMessage"), icon: MapPin, run: () => onJumpToMessage?.(entry.messageId) }]}
                      menuLabel={t("bot.filesMoreActions")}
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
