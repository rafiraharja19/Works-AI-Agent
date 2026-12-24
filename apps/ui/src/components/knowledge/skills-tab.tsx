import { useId, useState } from "react";
import { CodeView } from "@/components/code-view";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, QueryState, Row, pageInput, useAction } from "@/components/kit";
import { PaneBlock, PaneNote } from "@/components/settings/pane-form";
import { PathPicker } from "@/components/ui/path-picker";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";
import { skillsApi, type SkillProposal } from "@/lib/knowledge-api";
import { confirmAction } from "@/lib/confirm";
import { Select } from "@/components/ui/select";

function DiffView({ diff }: { diff: string }) {
  return <CodeView code={diff} diff variant="compact" maxHeight="18rem" label="Changes from the current version" className="rounded-md" />;
}

/** `onDone` dijalankan sebelum antrean disegarkan, supaya halaman tinjau pindah dulu. */
export function ProposalCard({ proposal, onDone }: { proposal: SkillProposal; onDone?: () => unknown }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const detail = useQuery({ queryKey: ["skill-proposal", proposal.name], queryFn: () => skillsApi.proposal(proposal.name) });
  const refresh = async () => {
    await onDone?.();
    await queryClient.invalidateQueries({ queryKey: ["skills"] });
    await queryClient.invalidateQueries({ queryKey: ["skill-proposals"] });
  };

  return (
    <>
      <Row
        label={<span className="font-semibold">{proposal.name}</span>}
        description={
          <>
            <span className="mb-0.5 flex flex-wrap items-center gap-2">
              <Badge>Skill</Badge>
              <span>{proposal.kind === "update" ? "Update" : "New"} · {proposal.proposed_by === "user" ? "from you" : "proposed by Works"} · {proposal.source}</span>
            </span>
            <span className="block break-words">{proposal.description}</span>
          </>
        }
      />
      {proposal.origin ? <PaneNote className="break-all font-mono">{proposal.origin}</PaneNote> : null}
      {proposal.requested_tools.length > 0 ? <PaneNote>Asks for tools: {proposal.requested_tools.join(", ")} (a request only; it does not grant any permission).</PaneNote> : null}
      {proposal.warnings.map((warning) => (
        <PaneNote key={warning} role="alert" className="text-warning-text">
          ⚠ {warning}
        </PaneNote>
      ))}
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => skillsApi.reject(proposal.name), "Proposal rejected")) && (await refresh())}>
          Reject
        </Button>
        <Button variant="secondary"
          size={28}
          disabled={busy || !detail.data}
          onClick={async () => {
            if ((await confirmAction(`Works will be able to use the instructions in "${proposal.name}".`, { title: "Approve skill?", confirmLabel: "Approve" })) && (await run(() => skillsApi.approve(proposal.name), "Skill approved"))) await refresh();
          }}
        >
          Approve
        </Button>
      </PaneBlock>
      <PaneBlock>
        <QueryState query={detail}>
          {detail.data ? (
            <>
              {detail.data.diff ? (
                <>
                  <p className="font-semibold">Changes from the current version</p>
                  <div className="mt-1.5">
                    <DiffView diff={detail.data.diff} />
                  </div>
                </>
              ) : null}
              <p className={detail.data.diff ? "mt-3 font-semibold" : "font-semibold"}>SKILL.md</p>
              <div className="mt-1.5">
                <CodeView code={detail.data.content ?? "(empty)"} language="markdown" wrap variant="compact" maxHeight="18rem" label="SKILL.md" className="rounded-md" />
              </div>
              <p className="mt-2 text-footnote text-muted-foreground">Files: {detail.data.files?.map((file) => `${file.path} (${file.size} B)`).join(", ") || "none"}</p>
            </>
          ) : null}
        </QueryState>
      </PaneBlock>
    </>
  );
}

export function InstallForm({ onDone }: { onDone?: () => void } = {}) {
  const uid = useId();
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const [source, setSource] = useState<"folder" | "zip" | "git">("folder");
  const [location, setLocation] = useState("");
  const [subdir, setSubdir] = useState("");
  useUnsavedPrompt(Boolean(location.trim() || subdir.trim()));
  const locationLabel = source === "git" ? "Repository URL" : source === "zip" ? "Zip file path" : "Folder path";

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        let outcome: Awaited<ReturnType<typeof skillsApi.install>> | null = null;
        const ok = await run(async () => {
          outcome = await skillsApi.install(source, location.trim(), subdir.trim() || undefined);
        });
        if (ok && outcome) {
          setLocation("");
          await queryClient.invalidateQueries({ queryKey: ["skill-proposals"] });
          onDone?.();
        }
      }}
    >
      <Row label="Source">
        <Select
          aria-label="Source"
          className="w-64"
          value={source}
          onValueChange={(next) => setSource(next as "folder" | "zip" | "git")}
          options={[
            { value: "folder", label: "Folder on this computer" },
            { value: "zip", label: "Zip file on this computer" },
            { value: "git", label: "Git repository URL" },
          ]}
        />
      </Row>
      <FormRow label={locationLabel} htmlFor={`${uid}-location`}>
        {source === "git" ? (
          <input id={`${uid}-location`} className={pageInput} value={location} onChange={(e) => setLocation(e.target.value)} required placeholder="https://github.com/user/skill" />
        ) : (
          <PathPicker id={`${uid}-location`} mode={source === "zip" ? "file" : "folder"} value={location} onChange={setLocation} placeholder="D:\skills\my-skill" />
        )}
      </FormRow>
      {source === "git" ? (
        <FormRow label="Subfolder" description="Optional: where the skill lives inside the repository." htmlFor={`${uid}-subdir`}>
          <input id={`${uid}-subdir`} className={pageInput} value={subdir} onChange={(e) => setSubdir(e.target.value)} />
        </FormRow>
      ) : null}
      <PaneNote>Nothing is active until you approve it from the queue. Skills are only instructions: they never get permissions of their own.</PaneNote>
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        <Button variant="primary" type="submit" size={28} disabled={busy || !location.trim()}>
          Check and queue
        </Button>
      </PaneBlock>
    </form>
  );
}
