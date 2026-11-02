import { useI18n } from "@/lib/i18n";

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

export function ChatArtifactRecipe({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  if (!isRecipeArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  return (
    <div className="space-y-3">
      {artifact.description && (
        <p className="text-footnote text-muted-foreground">{artifact.description}</p>
      )}
      <div>
        <p className="mb-1 text-footnote font-semibold uppercase tracking-wide text-muted-foreground">
          {t("bot.artifactRecipeIngredients")}
        </p>
        <ul className="space-y-1">
          {artifact.ingredients.map((ingredient, index) => (
            <li key={index} className="flex items-start gap-2 text-body text-foreground">
              <span
                className="mt-0.5 size-3.5 shrink-0 rounded border border-border"
                aria-hidden="true"
              />
              {ingredient.amount ? `${ingredient.amount} ${ingredient.name}` : ingredient.name}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-1 text-footnote font-semibold uppercase tracking-wide text-muted-foreground">
          {t("bot.artifactRecipeSteps")}
        </p>
        <ol className="space-y-2">
          {artifact.steps.map((step, index) => (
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
      {artifact.notes && (
        <p className="rounded-lg border border-border bg-surface-2/30 p-2 text-footnote text-muted-foreground">
          {artifact.notes}
        </p>
      )}
    </div>
  );
}
