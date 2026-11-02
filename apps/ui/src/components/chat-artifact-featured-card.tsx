import { ExternalLink } from "lucide-react";
import { useI18n } from "@/lib/i18n";

type FeaturedCardArtifactData = {
  title: string;
  subtitle?: string;
  url?: string;
  description: string;
};

function isFeaturedCardArtifact(
  artifact: Record<string, unknown>,
): artifact is FeaturedCardArtifactData {
  return typeof artifact.title === "string" && typeof artifact.description === "string";
}

export function ChatArtifactFeaturedCard({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  if (!isFeaturedCardArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  return (
    <div className="space-y-2">
      {artifact.subtitle && <p className="text-footnote text-muted-foreground">{artifact.subtitle}</p>}
      <p className="text-body leading-relaxed text-foreground">{artifact.description}</p>
      {artifact.url && (
        <a
          href={artifact.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-footnote text-muted-foreground transition-colors hover:border-accent hover:text-foreground"
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
          {t("bot.artifactFeaturedCardVisit")}
        </a>
      )}
    </div>
  );
}
