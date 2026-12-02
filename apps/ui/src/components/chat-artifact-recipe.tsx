import { useState } from "react";
import { Button } from "@/components/ui/button";

type RecipeIngredientData = { name: string; amount?: string };
type RecipeStepData = { title: string; content: string };
type RecipeArtifactData = {
  description?: string;
  ingredients: RecipeIngredientData[];
  steps: RecipeStepData[];
  notes?: string;
};

function isRecipeArtifact(artifact: Record<string, unknown>): artifact is RecipeArtifactData {
  return (
    Array.isArray(artifact.ingredients) &&
    artifact.ingredients.length > 0 &&
    artifact.ingredients.every((ingredient) => {
      if (typeof ingredient !== "object" || ingredient === null) return false;
      return typeof (ingredient as Record<string, unknown>).name === "string";
    }) &&
    Array.isArray(artifact.steps) &&
    artifact.steps.length > 0 &&
    artifact.steps.every((step) => {
      if (typeof step !== "object" || step === null) return false;
      const s = step as Record<string, unknown>;
      return typeof s.title === "string" && typeof s.content === "string";
    })
  );
}

/** Lebih dari ini dilipat dengan "Show more" (K5). */
const FOLD_INGREDIENTS = 8;
const FOLD_STEPS = 5;

/** Bagian bergaris dan baris bergaris (mockup komponen chat tab 14, `.sec` dan `.r`). */
const SECTION = "border-t-[0.5px] border-border px-(--card-pad-x) first:border-t-0";
const SECTION_TITLE = `${SECTION} pt-(--card-pad-y) pb-1.5 text-footnote font-semibold text-muted-foreground`;
const ROW = "flex min-h-11 gap-2.5 border-t-[0.5px] border-border px-(--card-pad-x) py-2.25 text-body";

export function ChatArtifactRecipe({ artifact }: { artifact: Record<string, unknown> }) {
  const [expanded, setExpanded] = useState(false);
  if (!isRecipeArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  const foldable = artifact.ingredients.length > FOLD_INGREDIENTS || artifact.steps.length > FOLD_STEPS;
  const ingredients = foldable && !expanded ? artifact.ingredients.slice(0, FOLD_INGREDIENTS) : artifact.ingredients;
  const steps = foldable && !expanded ? artifact.steps.slice(0, FOLD_STEPS) : artifact.steps;

  return (
    // Margin negatif: garis baris menempel tepi kartu; padding pindah ke tiap bagian.
    <div className="-mx-(--card-pad-x) -my-(--card-pad-y) text-body">
      {artifact.description && (
        <div data-recipe="description" className={`${SECTION} py-(--card-pad-y)`}>
          <p className="text-footnote text-muted-foreground">{artifact.description}</p>
        </div>
      )}
      <p data-recipe="heading" className={SECTION_TITLE}>
        Ingredients
      </p>
      <ul>
        {ingredients.map((ingredient, index) => (
          <li key={index} data-recipe="ingredient" className={`${ROW} items-center`}>
            <span data-recipe="name" className="min-w-0 flex-1 text-foreground">{ingredient.name}</span>
            {ingredient.amount && (
              <span data-recipe="amount" className="max-w-1/2 font-mono text-footnote text-muted-foreground">{ingredient.amount}</span>
            )}
          </li>
        ))}
      </ul>
      <p className={SECTION_TITLE}>Steps</p>
      <ol>
        {steps.map((step, index) => (
          <li key={index} data-recipe="step" className={`${ROW} items-start`}>
            <span data-recipe="number" className="w-4 shrink-0 pt-px text-callout text-muted-foreground">{`${String(index + 1)}.`}</span>
            <div className="min-w-0 flex-1">
              <p data-recipe="step-title" className="font-semibold text-foreground">{step.title}</p>
              <p data-recipe="step-content" className="text-callout text-muted-foreground">{step.content}</p>
            </div>
          </li>
        ))}
      </ol>
      {foldable && (
        <div className={`${SECTION} py-(--card-pad-y)`}>
          <Button variant="plain" size="sm" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
            {expanded ? "Show less" : "Show more"}
          </Button>
        </div>
      )}
      {artifact.notes && (
        <div className={`${SECTION} py-(--card-pad-y)`}>
          <p data-recipe="note" className="rounded-control bg-status-info-bg px-2.5 py-2 text-footnote text-status-info-text">
            {artifact.notes}
          </p>
        </div>
      )}
    </div>
  );
}
