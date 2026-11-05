import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { UnstyledButton } from "@/components/ui/unstyled";

type OptionsCardOptionData = { title: string; description: string; bullets: string[] };
type OptionsCardArtifactData = { options: OptionsCardOptionData[] };

function isOptionsCardArtifact(
  artifact: Record<string, unknown>,
): artifact is OptionsCardArtifactData {
  return (
    Array.isArray(artifact.options) &&
    artifact.options.length >= 2 &&
    artifact.options.every((option) => {
      if (typeof option !== "object" || option === null) return false;
      const o = option as Record<string, unknown>;
      return (
        typeof o.title === "string" &&
        typeof o.description === "string" &&
        Array.isArray(o.bullets) &&
        o.bullets.every((bullet) => typeof bullet === "string")
      );
    })
  );
}

/** Opsi dengan lebih dari ini butir dilipat dengan "Show more" (N14b-64). */
const FOLD_BULLETS = 4;

export function ChatArtifactOptionsCard({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  if (!isOptionsCardArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  const foldable = artifact.options.some((option) => option.bullets.length > FOLD_BULLETS);
  const clamp = !foldable ? "" : expanded ? "max-h-[32rem] overflow-y-auto" : "max-h-64 overflow-hidden";

  return (
    <div className="space-y-2">
    {/* Terlipat: tinggi dibatasi dan dipotong; terbuka: dibatasi lebih longgar dan bisa digulir. */}
    <div
      data-options-grid
      className={`grid gap-3 sm:grid-cols-2 ${clamp}`}
    >
      {artifact.options.map((option, index) => (
        <div key={index} className="space-y-2 rounded-lg bg-surface-2 p-4">
          <h4 className="font-display text-body font-semibold text-foreground">{option.title}</h4>
          <p className="text-footnote text-muted-foreground">{option.description}</p>
          <ul className="space-y-1">
            {option.bullets.map((bullet, bulletIndex) => (
              <li key={bulletIndex} className="flex items-start gap-2 text-body text-foreground">
                <span
                  className="mt-0.5 icon-sm shrink-0 rounded border border-border"
                  aria-hidden="true"
                />
                {bullet}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
    {foldable && (
      <UnstyledButton
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        className="min-h-6 text-footnote text-accent-link hover:underline"
      >
        {expanded ? t("bot.artifactShowLess") : t("bot.artifactShowMore")}
      </UnstyledButton>
    )}
    </div>
  );
}
