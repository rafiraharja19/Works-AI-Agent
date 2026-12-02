import { ExternalLink } from "lucide-react";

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

const CELL = "px-(--card-pad-x) py-2 text-left align-top";
const BODY_CELL = `${CELL} border-t-[0.5px] border-border`;

export function ChatArtifactComparisonCard({ artifact }: { artifact: Record<string, unknown> }) {
  if (!isComparisonCardArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  const labels = artifact.items[0]?.attributes.map((attr) => attr.label) ?? [];

  return (
    // Tabel menempel tepi kartu; garis di atas baris kepala sudah dimiliki bingkai ChatBlock.
    <div className="in-data-chat-block-body:-mx-(--card-pad-x) in-data-chat-block-body:-my-(--card-pad-y) overflow-x-auto">
      <table className="w-full border-collapse text-callout">
        <thead>
          <tr>
            <td className={CELL} />
            {artifact.items.map((item, index) => (
              <th key={index} scope="col" className={`${CELL} font-semibold text-foreground`}>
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
              <th scope="row" className={`${BODY_CELL} w-30 text-footnote font-normal text-muted-foreground`}>
                {label}
              </th>
              {artifact.items.map((item, colIndex) => (
                <td key={colIndex} className={BODY_CELL}>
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
