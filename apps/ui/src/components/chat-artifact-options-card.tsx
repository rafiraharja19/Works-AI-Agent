import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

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
  const [expanded, setExpanded] = useState(false);
  // Hanya keadaan tampilan: kosong saat kartu dibuat, tidak dikirim ke model.
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  if (!isOptionsCardArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  const foldable = artifact.options.some((option) => option.bullets.length > FOLD_BULLETS);

  return (
    // Margin negatif: kolom menempel tepi kartu (mockup komponen chat tab 19); padding pindah ke tiap kolom.
    <div className="@container -mx-(--card-pad-x) -my-(--card-pad-y) text-body">
      <div data-options-grid className={`grid @min-[560px]:grid-cols-2 ${foldable && expanded ? "max-h-[32rem] overflow-y-auto" : ""}`}>
        {artifact.options.map((option, index) => (
          <div
            key={index}
            data-options="cell"
            className="min-w-0 border-t-[0.5px] border-border px-(--card-pad-x) pt-(--card-pad-y) pb-3 first:border-t-0 @min-[560px]:border-l-[0.5px] @min-[560px]:odd:border-l-0 @min-[560px]:[&:nth-child(-n+2)]:border-t-0"
          >
            <h4 className="text-headline font-semibold text-foreground">{option.title}</h4>
            <p className="text-footnote text-muted-foreground">{option.description}</p>
            <ul className="mt-2">
              {/* Butir terlipat tidak dirender, supaya kotak centang tersembunyi tidak bisa difokus. */}
              {(expanded ? option.bullets : option.bullets.slice(0, FOLD_BULLETS)).map((bullet, bulletIndex) => {
                const key = `${String(index)}-${String(bulletIndex)}`;
                return (
                  <li key={key} className="mt-1">
                    <Checkbox
                      checked={checked[key] ?? false}
                      onChange={(value) => setChecked((previous) => ({ ...previous, [key]: value }))}
                      label={<span className={checked[key] ? "text-muted-foreground line-through" : "text-foreground"}>{bullet}</span>}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {foldable && (
        <div data-options="more" className="border-t-[0.5px] border-border px-(--card-pad-x) py-(--card-pad-y)">
          <Button variant="plain" size="sm" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
            {expanded ? "Show less" : "Show more"}
          </Button>
        </div>
      )}
    </div>
  );
}
