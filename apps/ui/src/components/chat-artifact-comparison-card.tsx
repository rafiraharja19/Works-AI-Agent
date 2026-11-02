import { ExternalLink } from "lucide-react";
import { useI18n } from "@/lib/i18n";

type ComparisonAttributeData = { label: string; value: string };
type ComparisonItemData = { name: string; url?: string; attributes: ComparisonAttributeData[] };
type ComparisonCardArtifactData = { items: ComparisonItemData[] };

function isComparisonAttribute(value: unknown): value is ComparisonAttributeData {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.label === "string" && typeof v.value === "string";
}

function isComparisonCardArtifact(
  artifact: Record<string, unknown>,
): artifact is ComparisonCardArtifactData {
  return (
    Array.isArray(artifact.items) &&
    artifact.items.length >= 2 &&
    artifact.items.every((item) => {
      if (typeof item !== "object" || item === null) return false;
      const i = item as Record<string, unknown>;
      return (
        typeof i.name === "string" &&
        Array.isArray(i.attributes) &&
        i.attributes.every(isComparisonAttribute)
      );
    })
  );
}

export function ChatArtifactComparisonCard({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  if (!isComparisonCardArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  const labels = artifact.items[0]?.attributes.map((attr) => attr.label) ?? [];

  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full border-collapse text-footnote">
        <thead>
          <tr>
            <th className="border-b border-border bg-surface-2/50 px-2 py-1.5 text-left font-semibold" />
            {artifact.items.map((item, index) => (
              <th
                key={index}
                className="border-b border-border bg-surface-2/50 px-2 py-1.5 text-left font-semibold"
              >
                {item.url ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-accent-link"
                  >
                    {item.name}
                    <ExternalLink className="icon-sm" aria-hidden="true" />
                  </a>
                ) : (
                  item.name
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, rowIndex) => (
            <tr key={rowIndex}>
              <td className="border-b border-border px-2 py-1.5 align-top font-semibold text-muted-foreground">
                {label}
              </td>
              {artifact.items.map((item, colIndex) => (
                <td key={colIndex} className="border-b border-border px-2 py-1.5 align-top">
                  {item.attributes[rowIndex]?.value ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
