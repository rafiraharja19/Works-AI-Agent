import { useAiImageUrl } from "@/lib/ai-images";
import { useI18n } from "@/lib/i18n";

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Pemutar audio hasil tool `text_to_speech`. Berkas WAV di `ai-generated/` hanya bisa diambil dengan token sesi, jadi diunduh lalu diputar dari object URL. */
export function ChatArtifactAudio({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  const url = useAiImageUrl(artifact);
  const text = typeof artifact.text === "string" && artifact.text.trim() ? artifact.text : null;
  const duration = typeof artifact.duration_seconds === "number" ? artifact.duration_seconds : null;

  if (typeof artifact.storage_path !== "string" || !artifact.storage_path || !url) {
    return (
      <p role="alert" className="text-body text-destructive-text">
        {t("bot.audioUnavailable")}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        {/* Suara sintetis dari teks; transkripnya tersedia di bawah, jadi tidak perlu trek caption. */}
        <audio controls preload="metadata" src={url} aria-label={t("bot.audioLabel")} className="h-10 min-w-0 flex-1" />
        {duration !== null ? <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">{formatDuration(duration)}</span> : null}
      </div>
      {text ? (
        <details className="text-body">
          <summary className="cursor-pointer text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t("bot.audioTranscript")}
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-foreground">{text}</p>
        </details>
      ) : null}
    </div>
  );
}
