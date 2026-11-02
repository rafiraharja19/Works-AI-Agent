import { useI18n } from "@/lib/i18n";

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

export function ChatArtifactOptionsCard({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  if (!isOptionsCardArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {artifact.options.map((option, index) => (
        <div key={index} className="space-y-2 rounded-lg bg-surface-2 p-4">
          <h4 className="font-display text-body font-semibold text-foreground">{option.title}</h4>
          <p className="text-footnote text-muted-foreground">{option.description}</p>
          <ul className="space-y-1">
            {option.bullets.map((bullet, bulletIndex) => (
              <li key={bulletIndex} className="flex items-start gap-2 text-body text-foreground">
                <span
                  className="mt-0.5 size-3.5 shrink-0 rounded border border-border"
                  aria-hidden="true"
                />
                {bullet}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
