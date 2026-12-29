import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Badge, PaneCard, useAction } from "@/components/kit";
import { useMemorySuggestions } from "@/components/knowledge/memory-data";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { Button } from "@/components/ui/button";
import { learningApi, type LearningProposal } from "@/lib/settings-api";

const SOURCE_LABEL = {
  web: "this chat read a web page",
  browser: "this chat used the browser",
  attachment: "this chat looked at an attachment",
  outside_file: "this chat read a file outside your work folder",
};

const reasonOf = (proposal: LearningProposal) =>
  proposal.reason === "untrusted_source"
    ? `Not saved automatically: ${(proposal.source_kind && SOURCE_LABEL[proposal.source_kind]) ?? "this chat read outside content"}. Check that it is really about you.`
    : "Saved to memory when you approve.";

const untilOf = (value: string) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** Antrean usulan memori di puncak halaman Memory; `focus` untuk tautan `?section=suggested` (N-9). */
export function MemorySuggestions({ focus }: { focus: boolean }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const suggestions = useMemorySuggestions();
  const box = useRef<HTMLDivElement>(null);
  const items = suggestions.data ?? [];
  const shown = suggestions.isError || items.length > 0;

  useEffect(() => {
    if (!focus || !shown) return;
    box.current?.scrollIntoView({ block: "start" });
    box.current?.focus();
  }, [focus, shown]);

  async function decide(id: number, action: "approve" | "reject") {
    if (!(await run(() => (action === "approve" ? learningApi.approve(id) : learningApi.reject(id))))) return;
    await queryClient.invalidateQueries({ queryKey: ["learning-proposals"] });
    await queryClient.invalidateQueries({ queryKey: ["learning-recent"] });
    await queryClient.invalidateQueries({ queryKey: ["memories"] });
  }

  if (!shown) return null;
  return (
    <div ref={box} tabIndex={-1} className="mt-9 outline-none">
      <PaneCard title="Suggested memories" badge={items.length > 0 ? <Badge tone="info">{items.length}</Badge> : null} note="Nothing here is used until you approve it.">
        <PaneQuery query={suggestions}>
          {items.map((proposal) => (
            <PaneBlock key={proposal.id} className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1 basis-56">
                <p className="whitespace-pre-wrap break-words text-callout font-medium">{proposal.payload.content}</p>
                {proposal.payload.replaces_text ? <p className="mt-0.5 whitespace-pre-wrap break-words text-footnote text-muted-foreground">Replaces: {proposal.payload.replaces_text}</p> : null}
                {proposal.payload.expires_at ? <p className="mt-0.5 text-footnote text-muted-foreground">Until {untilOf(proposal.payload.expires_at)}</p> : null}
                <p className="mt-0.5 text-footnote text-muted-foreground">{reasonOf(proposal)}</p>
              </div>
              <Button size={28} variant="secondary" disabled={busy} onClick={() => void decide(proposal.id, "reject")}>
                Reject
              </Button>
              <Button size={28} variant="secondary" disabled={busy} onClick={() => void decide(proposal.id, "approve")}>
                Approve
              </Button>
            </PaneBlock>
          ))}
        </PaneQuery>
      </PaneCard>
    </div>
  );
}
