import type { ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { CodeView } from "@/components/code-view";
import { PaneCard, Row, useAction } from "@/components/kit";
import { ItemCard } from "@/components/knowledge/catalog-tab";
import { ProposalCard } from "@/components/knowledge/skills-tab";
import { pluginsQuery } from "@/components/knowledge/skills-tools-data";
import { GoneCard, LoadingCard, SkillsToolsShell } from "@/components/knowledge/skills-tools-shell";
import { WaitingCard } from "@/components/knowledge/tools-section";
import { PaneBlock, PaneNote } from "@/components/settings/pane-form";
import { PluginProposalRow } from "@/components/settings/plugins-section";
import { Button } from "@/components/ui/button";
import { catalogApi, skillsApi } from "@/lib/knowledge-api";
import { learningApi, type LearningProposal } from "@/lib/settings-api";
import { toolsApi } from "@/lib/tools-api";

type PageProps = { id: string; onDone: () => Promise<void> };
type QueueQuery = { isPending: boolean; isError: boolean; error: unknown };

/** Halaman tinjau satu butir antrean: memuat, sudah tidak menunggu, atau kartunya. */
function Frame({ query, title, children }: { query: QueueQuery; title?: string; children: ReactNode }) {
  return (
    <SkillsToolsShell title={title ?? "Review"}>
      {query.isPending || (query.isError && !title) ? <LoadingCard query={query} /> : title ? children : <GoneCard message="This item is no longer waiting." />}
    </SkillsToolsShell>
  );
}

function SkillReview({ id, onDone }: PageProps) {
  const query = useQuery({ queryKey: ["skill-proposals"], queryFn: skillsApi.proposals });
  const proposal = query.data?.find((item) => item.name === id);
  return (
    <Frame query={query} title={proposal?.name}>
      {proposal ? (
        <PaneCard>
          <ProposalCard proposal={proposal} onDone={onDone} />
        </PaneCard>
      ) : null}
    </Frame>
  );
}

function CatalogReview({ id, onDone }: PageProps) {
  const query = useQuery({ queryKey: ["catalog", "queued"], queryFn: () => catalogApi.list("queued") });
  const item = query.data?.find((entry) => entry.id === id);
  return (
    <Frame query={query} title={item?.name}>
      {item ? (
        <PaneCard>
          <ItemCard item={item} waiting onDone={onDone} />
        </PaneCard>
      ) : null}
    </Frame>
  );
}

function ToolReview({ id, onDone }: PageProps) {
  const query = useQuery({ queryKey: ["supervisor-tools"], queryFn: toolsApi.list, refetchInterval: 8000 });
  const card = query.data?.waiting.find((item) => item.name === id);
  return (
    <Frame query={query} title={card?.name}>
      {card ? (
        <PaneCard>
          <WaitingCard card={card} onDone={onDone} />
        </PaneCard>
      ) : null}
    </Frame>
  );
}

function PluginReview({ id, onDone }: PageProps) {
  const query = useQuery(pluginsQuery);
  const plugin = query.data?.proposals.find((item) => item.name === id);
  return (
    <Frame query={query} title={plugin?.name}>
      {plugin ? (
        <PaneCard>
          <PluginProposalRow plugin={plugin} onDone={onDone} />
        </PaneCard>
      ) : null}
    </Frame>
  );
}

/** Usulan skill dari Learning: menyetujui hanya mengirimnya ke pemeriksaan keamanan. */
function LessonCards({ proposal, onDone }: { proposal: LearningProposal; onDone: () => Promise<void> }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const decide = async (send: boolean) => {
    if (!(await run(() => (send ? learningApi.approve(proposal.id) : learningApi.reject(proposal.id)), send ? "Sent to the safety checks" : "Suggestion rejected"))) return;
    await onDone();
    await Promise.all(["learning-proposals", "skill-proposals"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  };
  return (
    <>
      <PaneCard>
        <Row label={proposal.payload.name} description={proposal.payload.description} />
      </PaneCard>
      <PaneCard title="Instructions">
        <PaneBlock>
          <CodeView code={proposal.payload.instructions ?? "(empty)"} language="markdown" wrap variant="compact" maxHeight="18rem" label="Instructions" className="rounded-md" />
        </PaneBlock>
        <PaneNote>Approving only sends it to the safety checks; it is not turned on until you approve it again.</PaneNote>
        <PaneBlock className="flex flex-wrap justify-end gap-2">
          <Button size={28} variant="secondary" disabled={busy} onClick={() => void decide(false)}>
            Reject
          </Button>
          <Button size={28} variant="secondary" disabled={busy} onClick={() => void decide(true)}>
            Send to safety checks
          </Button>
        </PaneBlock>
      </PaneCard>
    </>
  );
}

function LessonReview({ id, onDone }: PageProps) {
  const query = useQuery({ queryKey: ["learning-proposals"], queryFn: learningApi.proposals });
  const proposal = query.data?.find((item) => String(item.id) === id && item.kind === "skill");
  return (
    <Frame query={query} title={proposal?.payload.name}>
      {proposal ? <LessonCards proposal={proposal} onDone={onDone} /> : null}
    </Frame>
  );
}

const PAGES = { skill: SkillReview, catalog: CatalogReview, tool: ToolReview, plugin: PluginReview, lesson: LessonReview };

export function SkillsToolsReview({ kind, name }: { kind: string; name: string }) {
  const navigate = useNavigate();
  const onDone = () => navigate({ to: "/skills-tools", search: { tab: "installed" } });
  if (!Object.hasOwn(PAGES, kind)) {
    return (
      <SkillsToolsShell title="Review">
        <GoneCard message="This page does not exist." />
      </SkillsToolsShell>
    );
  }
  const Page = PAGES[kind as keyof typeof PAGES];
  return <Page key={`${kind}/${name}`} id={name} onDone={onDone} />;
}
