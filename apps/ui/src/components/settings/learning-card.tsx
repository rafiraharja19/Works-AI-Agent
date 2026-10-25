import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge, Card, Checkbox, QueryState, useAction } from "@/components/kit";
import { learningApi, type LearningProposal } from "@/lib/settings-api";

function Proposal({ proposal, busy, onDecide }: { proposal: LearningProposal; busy: boolean; onDecide: (id: number, action: "approve" | "reject") => void }) {
  const isSkill = proposal.kind === "skill";
  return (
    <li className="flex flex-wrap items-start gap-2 py-3 first:pt-0">
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <Badge>{isSkill ? "Skill" : "Memory"}</Badge>
          <span className="font-medium">{isSkill ? proposal.payload.name : proposal.payload.content}</span>
        </p>
        {isSkill ? (
          <details className="mt-1 text-sm text-muted-foreground">
            <summary className="cursor-pointer">{proposal.payload.description}</summary>
            <p className="mt-2 whitespace-pre-wrap text-foreground">{proposal.payload.instructions}</p>
          </details>
        ) : null}
        <p className="mt-1 text-xs text-muted-foreground">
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
  const { busy, run } = useAction();
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["learning"] });
    await queryClient.invalidateQueries({ queryKey: ["learning-proposals"] });
  };

  return (
    <Card
      title="Learning suggestions"
      description="After a long task, a correction, or a tool that failed and then worked, Works can look back and suggest something worth remembering or a reusable skill. Nothing is saved or turned on without your approval."
    >
      <QueryState query={overview}>
        <Checkbox
          label="Review finished tasks in the background"
          checked={overview.data?.enabled ?? false}
          disabled={busy}
          onChange={async (enabled) => (await run(() => learningApi.save({ enabled }), enabled ? "Background learning on" : "Background learning off")) && (await refresh())}
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Off by default. Uses {overview.data?.quota.used ?? 0} of {overview.data?.quota.limit ?? 0} background calls today (see Usage).
        </p>
      </QueryState>
      <div className="mt-4 border-t border-border pt-4">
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
    </Card>
  );
}
