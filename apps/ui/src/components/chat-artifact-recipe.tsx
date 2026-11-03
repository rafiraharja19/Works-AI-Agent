import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { UnstyledButton } from "@/components/ui/unstyled";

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

export function ChatArtifactRecipe({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  if (!isRecipeArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  const foldable = artifact.ingredients.length > FOLD_INGREDIENTS || artifact.steps.length > FOLD_STEPS;
  const ingredients = foldable && !expanded ? artifact.ingredients.slice(0, FOLD_INGREDIENTS) : artifact.ingredients;
  const steps = foldable && !expanded ? artifact.steps.slice(0, FOLD_STEPS) : artifact.steps;

  return (
    <div className="space-y-3">
      {artifact.description && (
        <p className="text-footnote text-muted-foreground">{artifact.description}</p>
      )}
      <div>
        <p className="mb-1 text-footnote font-semibold text-muted-foreground">
          {t("bot.artifactRecipeIngredients")}
        </p>
        <ul className="space-y-1">
          {ingredients.map((ingredient, index) => (
            <li key={index} className="flex items-start gap-2 text-body text-foreground">
              <span
                className="mt-0.5 icon-sm shrink-0 rounded border border-border"
                aria-hidden="true"
              />
              {ingredient.amount ? `${ingredient.amount} ${ingredient.name}` : ingredient.name}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-1 text-footnote font-semibold text-muted-foreground">
          {t("bot.artifactRecipeSteps")}
        </p>
        <ol className="space-y-2">
          {steps.map((step, index) => (
            <li key={index} className="flex gap-2 text-body">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-footnote font-semibold text-accent-foreground">
                {index + 1}
              </span>
              <div>
                <p className="font-semibold text-foreground">{step.title}</p>
                <p className="text-muted-foreground">{step.content}</p>
              </div>
            </li>
          ))}
        </ol>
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
      {artifact.notes && (
        <p className="rounded-lg border border-border bg-surface-2/30 p-2 text-footnote text-muted-foreground">
          {artifact.notes}
        </p>
      )}
    </div>
  );
}
