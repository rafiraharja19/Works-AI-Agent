import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Badge, Checkbox, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { Switch } from "@/components/ui/switch";
import { PaneCard } from "@/components/settings/usage-section";
import { memoryApi } from "@/lib/knowledge-api";
import { learningApi, type LearningMode, type LearningProposal } from "@/lib/settings-api";

const TRIGGER_LABEL: Record<string, string> = {
  correction: "After a correction",
  recovered: "After a fix",
  failure: "From a task that failed",
  success: "From a task that worked",
  multi_step: "From a long task",
  habit: "From how you work",
};

function Learned({ proposal, busy, onUndo }: { proposal: LearningProposal; busy: boolean; onUndo: (memoryId: string) => void }) {
  const isSkill = proposal.kind === "skill";
  const memoryId = proposal.result?.memory_id;
  return (
    <li className="flex flex-wrap items-start gap-2 py-3 first:pt-0">
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 text-body">
          <Badge>{isSkill ? "Skill" : "Memory"}</Badge>
          <span className="font-semibold">{isSkill ? proposal.payload.name : proposal.payload.content}</span>
        </p>
        <p className="mt-1 text-footnote text-muted-foreground">
          {TRIGGER_LABEL[proposal.trigger_kind] ?? "Learned"}. {isSkill ? "Sent to the safety checks; it is not turned on until you approve it there." : "Saved to memory automatically."}
        </p>
      </div>
      {!isSkill && memoryId ? (
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => onUndo(memoryId)}>
          Undo
        </Button>
      ) : null}
    </li>
  );
}

function Proposal({ proposal, busy, onDecide }: { proposal: LearningProposal; busy: boolean; onDecide: (id: number, action: "approve" | "reject") => void }) {
  const isSkill = proposal.kind === "skill";
  return (
    <li className="flex flex-wrap items-start gap-2 py-3 first:pt-0">
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 text-body">
          <Badge>{isSkill ? "Skill" : "Memory"}</Badge>
          <span className="font-semibold">{isSkill ? proposal.payload.name : proposal.payload.content}</span>
        </p>
        {isSkill ? (
          <details className="mt-1 text-body text-muted-foreground">
            <summary className="cursor-pointer">{proposal.payload.description}</summary>
            <p className="mt-2 whitespace-pre-wrap text-foreground">{proposal.payload.instructions}</p>
          </details>
        ) : null}
        <p className="mt-1 text-footnote text-muted-foreground">
          {isSkill ? "Approving only sends it to the safety checks; it is not turned on until you approve it again." : "Saved to memory when you approve."}
        </p>
      </div>
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => onDecide(proposal.id, "approve")}>
        Approve
      </Button>
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => onDecide(proposal.id, "reject")}>
        Reject
      </Button>
    </li>
  );
}

export function LearningCard() {
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: ["learning"], queryFn: learningApi.get });
  const proposals = useQuery({ queryKey: ["learning-proposals"], queryFn: learningApi.proposals });
  const recent = useQuery({ queryKey: ["learning-recent"], queryFn: learningApi.recent });
  const { busy, run } = useAction();
  const [limit, setLimit] = useState("100");
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["learning"] });
    await queryClient.invalidateQueries({ queryKey: ["learning-proposals"] });
    await queryClient.invalidateQueries({ queryKey: ["learning-recent"] });
  };
  const unlimited = overview.data?.quota.unlimited ?? true;
  const parsedLimit = Number.parseInt(limit, 10);

  const weekAgo = Date.now() - 7 * 86_400_000;
  const lessons = (recent.data ?? []).filter((item) => item.decided_at && new Date(item.decided_at).getTime() >= weekAgo).length;
  const enabled = overview.data?.enabled ?? true;

  return (
    <PaneCard
      title="Learning"
      note="moved here from Approvals"
      actions={
        <Switch
          aria-label="Learn from my work in the background"
          checked={enabled}
          disabled={busy || !overview.data}
          onCheckedChange={async (value) => (await run(() => learningApi.save({ enabled: value }), value ? "Background learning on" : "Background learning off")) && (await refresh())}
        />
      }
    >
      <p className="border-t border-border px-3.5 py-2 text-footnote text-muted-foreground">
        Works learns from your feedback in the background. {lessons === 1 ? "1 lesson" : `${lessons} lessons`} this week. Memories it learns are saved automatically and you can undo any of them. A skill it proposes only goes to the safety checks and is never turned on automatically.
      </p>
      <div className="border-t border-border px-3.5 py-3">
      <QueryState query={overview}>
        {overview.data?.enabled ?? true ? (
          <div className="mt-3 space-y-1">
            <SegmentedControl<Exclude<LearningMode, "off">>
              label="Learning level"
              value={overview.data?.mode === "agresif" ? "agresif" : "standar"}
              options={[
                { value: "standar", label: "Standard" },
                { value: "agresif", label: "Thorough" },
              ]}
              onChange={async (mode) => (await run(() => learningApi.save({ mode }), mode === "agresif" ? "Learning level: thorough" : "Learning level: standard")) && (await refresh())}
            />
            <p className="text-footnote text-muted-foreground">Standard saves only what is clearly stable. Thorough learns more often and looks at the last few turns when it recalls a memory.</p>
          </div>
        ) : null}
        <p className="mt-1 text-footnote text-muted-foreground">
          On by default. {overview.data?.quota.used ?? 0} background {overview.data?.quota.used === 1 ? "call" : "calls"} today{unlimited ? ", no daily limit" : ` of ${overview.data?.quota.limit ?? 0}`} (see Usage).
        </p>
        <div className="mt-3 space-y-2">
          <Checkbox
            label="No daily limit"
            checked={unlimited}
            disabled={busy}
            onChange={async (value) => (await run(() => learningApi.save({ daily_limit: value ? -1 : Math.max(1, Number.isInteger(parsedLimit) ? parsedLimit : 100) }), value ? "No daily limit" : "Daily limit set")) && (await refresh())}
          />
          {!unlimited ? (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                if (await run(() => learningApi.save({ daily_limit: parsedLimit }), "Daily limit saved")) await refresh();
              }}
            >
              <Field label="Calls per day" hint="0 turns background learning off.">
                <input className={inputClass} value={limit} onChange={(event) => setLimit(event.target.value)} inputMode="numeric" />
              </Field>
              <Button type="submit" size="sm" variant="secondary" disabled={busy || !Number.isInteger(parsedLimit) || parsedLimit < 0}>
                Save limit
              </Button>
            </form>
          ) : null}
        </div>
      </QueryState>
      <div className="mt-4 border-t border-border pt-4">
        <h3 className="mb-2 text-body font-semibold">Learned recently</h3>
        <QueryState query={recent}>
          {recent.data && recent.data.length > 0 ? (
            <ul className="divide-y divide-border">
              {recent.data.slice(0, 10).map((proposal) => (
                <Learned
                  key={proposal.id}
                  proposal={proposal}
                  busy={busy}
                  onUndo={async (memoryId) => {
                    if (await run(() => memoryApi.remove(memoryId), "Memory removed")) await refresh();
                  }}
                />
              ))}
            </ul>
          ) : (
            <EmptyState icon={GraduationCap}>Nothing learned yet. It appears here as Works learns.</EmptyState>
          )}
        </QueryState>
      </div>
      <div className="mt-4 border-t border-border pt-4">
        <h3 className="mb-2 text-body font-semibold">Waiting for you</h3>
        <QueryState query={proposals}>
          {proposals.data && proposals.data.length > 0 ? (
            <ul className="divide-y divide-border">
              {proposals.data.map((proposal) => (
                <Proposal
                  key={proposal.id}
                  proposal={proposal}
                  busy={busy}
                  onDecide={async (id, action) => {
                    if (await run(() => (action === "approve" ? learningApi.approve(id) : learningApi.reject(id)), action === "approve" ? "Suggestion approved" : "Suggestion rejected")) await refresh();
                  }}
                />
              ))}
            </ul>
          ) : (
            <EmptyState icon={GraduationCap}>No suggestions waiting for you.</EmptyState>
          )}
        </QueryState>
      </div>
      </div>
    </PaneCard>
  );
}
