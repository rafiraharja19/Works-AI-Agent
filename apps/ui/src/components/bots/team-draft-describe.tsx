import { useId, type ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type TeamDraftDescribeProps = {
  goal: string;
  drafting: boolean;
  modeSwitch: ReactNode;
  errorBlock: ReactNode;
  onGoalChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
};

/** Langkah pertama "From a description": kotak deskripsi sebelum draf diminta. */
export function TeamDraftDescribe({ goal, drafting, modeSwitch, errorBlock, onGoalChange, onSubmit, onCancel }: TeamDraftDescribeProps) {
  const goalId = useId();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>New team</DialogTitle>
        <DialogDescription>A low-cost model drafts the team and its bots.</DialogDescription>
      </DialogHeader>
      {modeSwitch}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={goalId} className="text-callout text-foreground">
          What should this team do?
        </label>
        <textarea
          id={goalId}
          autoFocus
          rows={5}
          maxLength={2000}
          value={goal}
          readOnly={drafting}
          onChange={(event) => onGoalChange(event.target.value)}
          placeholder="Make science videos for high school students: scripts, editing, and fact checks."
          className="w-full resize-y rounded-control border-[0.5px] border-emphasis bg-background px-2.5 py-2 text-body text-foreground placeholder:text-muted-foreground"
        />
      </div>
      <p role="status" className="text-footnote text-muted-foreground">
        {drafting ? "Drafting your team…" : "Nothing is saved until you review it. A draft never sets Full access."}
      </p>
      {errorBlock}
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {drafting ? "Stop drafting" : "Cancel"}
        </Button>
        <Button type="submit" variant="primary" disabled={!goal.trim() || drafting} loading={drafting}>
          <Sparkles aria-hidden="true" />
          Draft team
        </Button>
      </DialogFooter>
    </form>
  );
}
