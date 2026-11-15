import { Plus, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { ReorderList } from "@/components/ui/reorder-list";
import { Select } from "@/components/ui/select";
import { pageInput } from "@/components/kit";
import { cn } from "@/lib/utils";
import { MAX_STEPS, newDraft, type StepDraft } from "@/lib/workflow-steps";

const TYPE_OPTIONS = [
  { value: "agent", label: "Agent step" },
  { value: "approval", label: "Ask me first" },
];

/** Editor langkah workflow tanpa JSON (L4.7b): satu baris per langkah, urut dengan seret atau Space + panah (ReorderList). */
export function WorkflowStepsEditor({ steps, onChange }: { steps: StepDraft[]; onChange: (next: StepDraft[]) => void }) {
  const patch = (key: string, change: Partial<StepDraft>) => onChange(steps.map((step) => (step.key === key ? { ...step, ...change } : step)));
  return (
    <div>
      {steps.length > 0 ? (
        <ReorderList
          label="Workflow steps"
          items={steps}
          getId={(step) => step.key}
          getLabel={(step) => `step ${steps.findIndex((s) => s.key === step.key) + 1}`}
          onReorder={onChange}
          undoMessage="Steps reordered"
          renderItem={(step, index) => (
            <>
              <div className="w-36 shrink-0">
                <Select size="sm" aria-label={`Step ${index + 1} type`} value={step.type} onValueChange={(value) => patch(step.key, { type: value as StepDraft["type"] })} options={TYPE_OPTIONS} />
              </div>
              <input
                aria-label={`Step ${index + 1} ${step.type === "agent" ? "instruction" : "question"}`}
                className={cn(pageInput, "w-auto flex-1")}
                placeholder={step.type === "agent" ? "What should the agent do?" : "What should Works ask you?"}
                value={step.text}
                onChange={(event) => patch(step.key, { text: event.target.value })}
              />
              <input
                aria-label={`Step ${index + 1} id`}
                className={cn(pageInput, "w-28 shrink-0 font-mono text-footnote")}
                value={step.id}
                maxLength={32}
                spellCheck={false}
                onChange={(event) => patch(step.key, { id: event.target.value })}
              />
              <IconButton size="sm" label={`Remove step ${index + 1}`} onClick={() => onChange(steps.filter((s) => s.key !== step.key))}>
                <X aria-hidden="true" />
              </IconButton>
            </>
          )}
        />
      ) : null}
      <div className="px-3.5 py-2">
        <Button type="button" size="page" variant="secondary" disabled={steps.length >= MAX_STEPS} onClick={() => onChange([...steps, newDraft(steps)])}>
          <Plus aria-hidden="true" className="icon-md" />
          Add step
        </Button>
      </div>
    </div>
  );
}
