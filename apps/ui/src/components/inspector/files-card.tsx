import { useState } from "react";
import { Activity, BarChart3, ChevronDown, ChevronUp, CircleHelp, CookingPot, Download, FileText, ImageIcon, ListChecks, Loader2, MapPin, Monitor, Network, Scale, Sparkles, Table2, Files } from "lucide-react";
import { artifactTypeLabel } from "@/components/chat-artifact-card";
import type { ArtifactEntry } from "@/components/chat-artifact-panel";
import { FileTypeIcon } from "@/components/file-type-icon";
import { IconButton } from "@/components/icon-button";
import { InspectorCard } from "@/components/inspector/session-rail";
import { formatBytes } from "@/lib/compress";
import { downloadChatFile } from "@/lib/conversations";
import { SaveMenu } from "@/components/files/save-menu";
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
      <div className="space-y-3">
        {!hasItems && (
          <p className="px-3 py-4 text-center text-footnote text-muted-foreground">
            {t("bot.filesPanelEmpty")}
          </p>
        )}

        {inProgress.length > 0 && (
          <section>
            {sectionHeader(t("bot.filesGroupProgress"), inProgress.length, "progress")}
            {!collapsed.progress && (
              <div className="space-y-1">
                {inProgress.map((message, index) => (
                  <UnstyledButton
                    key={message.id}
                    type="button"
                    onClick={() => onJumpToMessage?.(message.id)}
                    className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-left transition-colors hover:border-accent hover:bg-accent/10"
                  >
                    <Loader2
                      className="size-4 shrink-0 animate-spin text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-body text-foreground">
                        {t("bot.filesProgressItem")}
                      </span>
                      <span className="block truncate text-footnote text-muted-foreground">
                        {t("bot.filesProgressMessage", {
                          number: index + 1,
                          message: message.text || t("bot.filesProgressNoText"),
                        })}
                      </span>
                    </span>
                  </UnstyledButton>
                ))}
              </div>
            )}
          </section>
        )}

        {uploaded.length > 0 && (
          <section>
            {sectionHeader(t("bot.filesGroupUploaded"), uploaded.length, "uploaded")}
            {!collapsed.uploaded && (
              <div className="space-y-2">
                {uploaded.map((item) => (
                  <div
                    key={item.key}
                    className={cn(
                      "rounded-xl border p-3",
                      item.fileId && activePreview?.fileId === item.fileId
                        ? "border-accent bg-accent/10"
                        : "border-border bg-background",
                    )}
                  >
                    <div className="flex min-h-8 items-start gap-3">
                      <FileTypeIcon
                        name={item.name}
                        mimeType={item.mimeType}
                        className="h-7 w-auto shrink-0"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-semibold text-foreground">
                          {item.name}
                        </span>
                        <span className="block font-mono text-footnote tracking-wide text-muted-foreground">
                          {[
                            item.size ? formatBytes(item.size) : null,
                            item.fileId ? t("bot.filesStoredRetention") : t("bot.filesNotStored"),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {!item.fileId && (
                          <span className="mt-0.5 block text-footnote text-muted-foreground">
                            {t("bot.filesNotStoredHint")}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {item.fileId && (
                        <>
                          <IconButton
                            label={t("bot.filesPreview")}
                            size="sm"
                            variant="secondary"
                            showTooltip
                            onClick={() => preview(item)}
                          >
                            <FileText aria-hidden="true" />
                          </IconButton>
                          <SaveMenu getBlob={chatFileBlob(item.fileId)} name={item.name}>
                            {() => (
                              <IconButton
                                label={t("bot.previewDownload")}
                                size="sm"
                                variant="secondary"
                                showTooltip
                              >
                                <Download aria-hidden="true" />
                              </IconButton>
                            )}
                          </SaveMenu>
                        </>
                      )}
                      <IconButton
                        label={t("bot.artifactJumpToMessage")}
                        size="sm"
                        variant="secondary"
                        showTooltip
                        onClick={() => onJumpToMessage?.(item.messageId)}
                      >
                        <MapPin aria-hidden="true" />
                      </IconButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {generated.length > 0 && (
          <section>
            {sectionHeader(t("bot.filesGroupGenerated"), generated.length, "generated")}
            {!collapsed.generated && (
              <div className="space-y-1">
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
                    <div
                      key={entry.id}
                      className="flex min-h-11 items-center gap-1 rounded-xl border border-border bg-background px-3 py-2 transition-colors hover:border-accent hover:bg-accent/10"
                    >
                      <UnstyledButton
                        type="button"
                        onClick={() => onOpenArtifact(entry.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <ArtifactIcon
                          className="size-4 shrink-0 text-accent-link"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-body font-semibold text-foreground">
                            {title}
                          </span>
                          <span className="block text-footnote text-muted-foreground">
                            {label}
                          </span>
                        </span>
                      </UnstyledButton>
                      <IconButton
                        label={t("bot.artifactJumpToMessage")}
                        size="sm"
                        variant="secondary"
                        showTooltip
                        onClick={() => onJumpToMessage?.(entry.messageId)}
                      >
                        <MapPin aria-hidden="true" />
                      </IconButton>
                    </div>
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
