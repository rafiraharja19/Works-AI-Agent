import { useId, useState } from "react";
import { CodeView } from "@/components/code-view";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, PaneHeading, QueryState, Row, pageInput, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { Sparkles } from "lucide-react";
import { PathPicker } from "@/components/ui/path-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { ToolsSection } from "@/components/knowledge/tools-section";
import { ToolsCard } from "@/components/knowledge/tools-card";
import { PluginsInstalled } from "@/components/settings/plugins-section";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";
import { skillsApi, type Skill, type SkillProposal } from "@/lib/knowledge-api";
import { confirmAction } from "@/lib/confirm";
import { Select } from "@/components/ui/select";
import { formatWhen } from "@/lib/format-when";

function DiffView({ diff }: { diff: string }) {
  return <CodeView code={diff} diff variant="compact" maxHeight="18rem" label="Changes from the current version" className="rounded-md" />;
}

export function ProposalCard({ proposal }: { proposal: SkillProposal }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const [open, setOpen] = useState(false);
  const detail = useQuery({ queryKey: ["skill-proposal", proposal.name], queryFn: () => skillsApi.proposal(proposal.name), enabled: open });
  const refresh = async () => {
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
        <Button size={28} variant="secondary" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Hide contents" : "Review contents"}
        </Button>
        <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => skillsApi.reject(proposal.name), "Proposal rejected")) && (await refresh())}>
          Reject
        </Button>
        <Button variant="secondary"
          size={28}
          disabled={busy || !open || !detail.data}
          title={open ? undefined : "Review the contents first"}
          onClick={async () => {
            if ((await confirmAction(`Works will be able to use the instructions in "${proposal.name}".`, { title: "Approve skill?", confirmLabel: "Approve" })) && (await run(() => skillsApi.approve(proposal.name), "Skill approved"))) await refresh();
          }}
        >
          Approve
        </Button>
      </PaneBlock>
      {open ? (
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
      ) : null}
    </>
  );
}

function SkillRow({ skill }: { skill: Skill }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["skills"] });
  const [showVersions, setShowVersions] = useState(false);
  const detail = useQuery({ queryKey: ["skill", skill.name, skill.revision], queryFn: () => skillsApi.detail(skill.name), enabled: showVersions });

  return (
    <>
      <Row
        label={<span className="font-semibold">{skill.name}</span>}
        description={
          <>
            <span className="mb-0.5 flex flex-wrap items-center gap-2">
              <span>rev {skill.revision}</span>
              <Badge tone={skill.enabled ? "good" : "neutral"}>{skill.enabled ? "On" : "Off"}</Badge>
              {skill.tampered ? <Badge tone="bad">Changed on disk: blocked</Badge> : null}
              <Badge>{skill.source}</Badge>
            </span>
            <span className="block break-words">{skill.description}</span>
            <span className="mt-0.5 block">
              Used {skill.use_count}× · worked {skill.success_count} · failed {skill.fail_count}
              {skill.requested_tools.length ? ` · asks for ${skill.requested_tools.join(", ")}` : ""}
            </span>
          </>
        }
      />
      {skill.tampered ? (
        <PaneNote role="alert" className="text-destructive-text">
          The files no longer match what you approved, so Works cannot use this skill. Roll back or reinstall it.
        </PaneNote>
      ) : null}
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => skillsApi.setEnabled(skill.name, !skill.enabled), skill.enabled ? "Skill turned off" : "Skill turned on")) && (await refresh())}>
          {skill.enabled ? "Turn off" : "Turn on"}
        </Button>
        <Button size={28} variant="secondary" onClick={() => setShowVersions(!showVersions)} aria-expanded={showVersions}>
          Versions
        </Button>
        <Button
          size={28}
          variant="secondary"
          disabled={busy || skill.revision < 2}
          title={skill.revision < 2 ? "No earlier version" : undefined}
          onClick={async () => {
            if ((await confirmAction(`"${skill.name}" returns to its previous version.`, { title: "Roll back skill?", confirmLabel: "Roll back" })) && (await run(() => skillsApi.rollback(skill.name), "Rolled back"))) await refresh();
          }}
        >
          Roll back
        </Button>
        <Button
          size={28}
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if ((await confirmAction(`"${skill.name}" is deleted with its history.`, { title: "Delete skill?", confirmLabel: "Delete", destructive: true })) && (await run(() => skillsApi.remove(skill.name), "Skill deleted"))) await refresh();
          }}
        >
          Delete
        </Button>
      </PaneBlock>
      {showVersions ? (
        <PaneBlock>
          <QueryState query={detail}>
            {detail.data?.versions && detail.data.versions.length > 0 ? (
              <ul>
                {detail.data.versions.map((version) => (
                  <li key={version.revision}>Revision {version.revision} (kept for roll back)</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">No earlier versions are kept yet.</p>
            )}
          </QueryState>
        </PaneBlock>
      ) : null}
    </>
  );
}

function DeletedSkills() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const deleted = useQuery({ queryKey: ["skills", "deleted"], queryFn: skillsApi.deleted });
  if (!deleted.data?.length) return null;
  return (
    <>
      <PaneHeading note="Skills Works asked to delete. Nothing is lost: restore one to turn it back on.">Deleted skills ({deleted.data.length})</PaneHeading>
      <PaneCard>
        {deleted.data.map((skill) => (
          <Row
            key={skill.name}
            label={<span className="font-semibold">{skill.name}</span>}
            description={
              <>
                <span className="block">deleted {skill.deleted_at ? formatWhen(skill.deleted_at) : ""}</span>
                <span className="block break-words">{skill.description}</span>
              </>
            }
          >
            <Button
              size={28}
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                if (await run(() => skillsApi.restore(skill.name), "Skill restored")) await queryClient.invalidateQueries({ queryKey: ["skills"] });
              }}
            >
              Restore
            </Button>
          </Row>
        ))}
      </PaneCard>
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

/** Tab Installed (L4.4a): tool, skill terpasang, plugin terpasang. `query` menyaring daftar. */
export function SkillsTab({ query = "" }: { query?: string } = {}) {
  const skills = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list });
  const needle = query.trim().toLowerCase();
  const shownSkills = (skills.data ?? []).filter((skill) => !needle || `${skill.name} ${skill.description}`.toLowerCase().includes(needle));

  return (
    <div>
      <ToolsSection />
      <ToolsCard query={query} />
      <PaneHeading note="Reusable know-how that Works loads when a task matches.">Installed skills</PaneHeading>
      <PaneCard>
        <PaneQuery query={skills}>
          {shownSkills.length > 0 ? (
            shownSkills.map((skill) => <SkillRow key={skill.name} skill={skill} />)
          ) : (
            <PaneBlock>
              <EmptyState icon={Sparkles}>No skills installed yet.</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
      <DeletedSkills />
      <PluginsInstalled query={query} />
    </div>
  );
}
