import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { CircleCheck, Sparkles } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { ToolsSection } from "@/components/knowledge/tools-section";
import { skillsApi, type Skill, type SkillProposal } from "@/lib/knowledge-api";
import { confirmAction } from "@/lib/confirm";
import { NativeSelect } from "@/components/ui/unstyled";

function DiffView({ diff }: { diff: string }) {
  return (
    <pre className="mt-2 max-h-72 overflow-auto rounded-md bg-surface-2/50 p-2 text-footnote leading-relaxed">
      {diff.split("\n").map((line, index) => (
        <span key={index} className={line.startsWith("+") ? "block text-success" : line.startsWith("-") ? "block text-destructive-text" : "block text-muted-foreground"}>
          {line || " "}
        </span>
      ))}
    </pre>
  );
}

function ProposalCard({ proposal }: { proposal: SkillProposal }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const detail = useQuery({ queryKey: ["skill-proposal", proposal.name], queryFn: () => skillsApi.proposal(proposal.name), enabled: open });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["skills"] });
    await queryClient.invalidateQueries({ queryKey: ["skill-proposals"] });
  };

  return (
    <li className="py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{proposal.name}</span>
        <Badge tone={proposal.kind === "update" ? "warn" : "neutral"}>{proposal.kind === "update" ? "Update" : "New"}</Badge>
        <Badge>{proposal.proposed_by === "user" ? "from you" : "proposed by the agent"}</Badge>
        <Badge>{proposal.source}</Badge>
      </div>
      <p className="mt-1 text-body text-muted-foreground">{proposal.description}</p>
      {proposal.origin ? <p className="mt-1 break-all font-mono text-footnote text-muted-foreground">{proposal.origin}</p> : null}
      {proposal.requested_tools.length > 0 ? (
        <p className="mt-1 text-footnote text-muted-foreground">Asks for tools: {proposal.requested_tools.join(", ")} (a request only; it does not grant any permission).</p>
      ) : null}
      {proposal.warnings.map((warning) => (
        <p key={warning} role="alert" className="mt-1 rounded-md border border-warning/40 bg-warning-bg p-2 text-footnote text-warning">
          ⚠ {warning}
        </p>
      ))}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Hide contents" : "Review contents"}
        </Button>
        <Button
          size="sm"
          disabled={busy || !open || !detail.data}
          title={open ? undefined : "Review the contents first"}
          onClick={async () => {
            if ((await confirmAction(`The agent will be able to use the instructions in "${proposal.name}".`, { title: "Approve skill?", confirmLabel: "Approve" })) && (await run(() => skillsApi.approve(proposal.name), "Skill approved"))) await refresh();
          }}
        >
          Approve
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => skillsApi.reject(proposal.name), "Proposal rejected")) && (await refresh())}>
          Reject
        </Button>
      </div>
      {open ? (
        <div className="mt-2 rounded-lg border border-border p-2">
          <QueryState query={detail}>
            {detail.data ? (
              <>
                {detail.data.diff ? (
                  <>
                    <p className="text-body font-semibold">Changes from the current version</p>
                    <DiffView diff={detail.data.diff} />
                  </>
                ) : null}
                <p className="mt-2 text-body font-semibold">SKILL.md</p>
                <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface-2/50 p-2 text-footnote">{detail.data.content ?? "(empty)"}</pre>
                <p className="mt-2 text-footnote text-muted-foreground">
                  Files: {detail.data.files?.map((file) => `${file.path} (${file.size} B)`).join(", ") || "none"}
                </p>
              </>
            ) : null}
          </QueryState>
        </div>
      ) : null}
    </li>
  );
}

function SkillRow({ skill }: { skill: Skill }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["skills"] });
  const [showVersions, setShowVersions] = useState(false);
  const detail = useQuery({ queryKey: ["skill", skill.name, skill.revision], queryFn: () => skillsApi.detail(skill.name), enabled: showVersions });

  return (
    <li className="py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{skill.name}</span>
        <span className="text-footnote text-muted-foreground">rev {skill.revision}</span>
        <Badge tone={skill.enabled ? "good" : "neutral"}>{skill.enabled ? "On" : "Off"}</Badge>
        {skill.tampered ? <Badge tone="bad">Changed on disk: blocked</Badge> : null}
        <Badge>{skill.source}</Badge>
      </div>
      <p className="mt-1 text-body text-muted-foreground">{skill.description}</p>
      <p className="mt-1 text-footnote text-muted-foreground">
        Used {skill.use_count}× · worked {skill.success_count} · failed {skill.fail_count}
        {skill.requested_tools.length ? ` · asks for ${skill.requested_tools.join(", ")}` : ""}
      </p>
      {skill.tampered ? <p role="alert" className="mt-1 text-footnote text-destructive-text">The files no longer match what you approved, so the agent cannot use this skill. Roll back or reinstall it.</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => skillsApi.setEnabled(skill.name, !skill.enabled), skill.enabled ? "Skill turned off" : "Skill turned on")) && (await refresh())}>
          {skill.enabled ? "Turn off" : "Turn on"}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setShowVersions(!showVersions)} aria-expanded={showVersions}>
          Versions
        </Button>
        <Button
          size="sm"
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
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if ((await confirmAction(`"${skill.name}" is deleted with its history.`, { title: "Delete skill?", confirmLabel: "Delete", destructive: true })) && (await run(() => skillsApi.remove(skill.name), "Skill deleted"))) await refresh();
          }}
        >
          Delete
        </Button>
      </div>
      {showVersions ? (
        <div className="mt-2 rounded-lg bg-surface-2/40 p-2 text-body">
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
        </div>
      ) : null}
    </li>
  );
}

function DeletedSkills() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const deleted = useQuery({ queryKey: ["skills", "deleted"], queryFn: skillsApi.deleted });
  if (!deleted.data?.length) return null;
  return (
    <Card title={`Deleted skills (${deleted.data.length})`} description="Skills the agent asked to delete. Nothing is lost: restore one to turn it back on.">
      <ul className="divide-y divide-border">
        {deleted.data.map((skill) => (
          <li key={skill.name} className="flex flex-wrap items-center gap-2 py-3 first:pt-0">
            <span className="font-semibold">{skill.name}</span>
            <span className="text-footnote text-muted-foreground">deleted {skill.deleted_at ? new Date(skill.deleted_at).toLocaleString() : ""}</span>
            <p className="basis-full text-body text-muted-foreground">{skill.description}</p>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                if (await run(() => skillsApi.restore(skill.name), "Skill restored")) await queryClient.invalidateQueries({ queryKey: ["skills"] });
              }}
            >
              Restore
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function InstallForm() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [source, setSource] = useState<"folder" | "zip" | "git">("folder");
  const [location, setLocation] = useState("");
  const [subdir, setSubdir] = useState("");

  return (
    <form
      className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        let outcome: Awaited<ReturnType<typeof skillsApi.install>> | null = null;
        const ok = await run(async () => {
          outcome = await skillsApi.install(source, location.trim(), subdir.trim() || undefined);
        });
        if (ok && outcome) {
          const result = outcome as Awaited<ReturnType<typeof skillsApi.install>>;
          if (result.unchanged) toast.message("This exact version is already installed.");
          else toast.success("Added to the approval queue. Review it below before it can be used.");
          setLocation("");
          await queryClient.invalidateQueries({ queryKey: ["skill-proposals"] });
        }
      }}
    >
      <Field label="Source">
        <NativeSelect className={inputClass} value={source} onChange={(e) => setSource(e.target.value as "folder" | "zip" | "git")}>
          <option value="folder">Folder on this computer</option>
          <option value="zip">Zip file on this computer</option>
          <option value="git">Git repository URL</option>
        </NativeSelect>
      </Field>
      <Field label={source === "git" ? "Repository URL" : source === "zip" ? "Zip file path" : "Folder path"}>
        <input className={inputClass} value={location} onChange={(e) => setLocation(e.target.value)} required placeholder={source === "git" ? "https://github.com/user/skill" : "D:\\skills\\my-skill"} />
      </Field>
      {source === "git" ? (
        <Field className="sm:col-span-2" label="Subfolder" hint="Optional: where the skill lives inside the repository.">
          <input className={inputClass} value={subdir} onChange={(e) => setSubdir(e.target.value)} />
        </Field>
      ) : null}
      <p className="text-footnote text-muted-foreground sm:col-span-2">Nothing is active until you approve it from the queue. Skills are only instructions: they never get permissions of their own.</p>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" disabled={busy || !location.trim()}>
          Check and queue
        </Button>
      </div>
    </form>
  );
}

export function SkillsTab() {
  const proposals = useQuery({ queryKey: ["skill-proposals"], queryFn: skillsApi.proposals, refetchInterval: 8000 });
  const skills = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list });
  const [installing, setInstalling] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <Card title={`Waiting for your approval${proposals.data?.length ? ` (${proposals.data.length})` : ""}`} description="New skills and updates — including ones the agent proposes itself — stay here until you read and approve them.">
        <QueryState query={proposals}>
          {proposals.data && proposals.data.length > 0 ? <ul className="divide-y divide-border">{proposals.data.map((proposal) => <ProposalCard key={proposal.name} proposal={proposal} />)}</ul> : <EmptyState icon={CircleCheck}>Nothing is waiting.</EmptyState>}
        </QueryState>
      </Card>
      <ToolsSection />
      <Card
        title="Installed skills"
        description="Reusable know-how in the agentskills.io format that the agent can load when a task matches."
        actions={<Button size="sm" onClick={() => setInstalling(!installing)}>{installing ? "Close" : "Install a skill"}</Button>}
      >
        {installing ? <InstallForm /> : null}
        <div className="mt-3">
          <QueryState query={skills}>
            {skills.data && skills.data.length > 0 ? <ul className="divide-y divide-border">{skills.data.map((skill) => <SkillRow key={skill.name} skill={skill} />)}</ul> : <EmptyState icon={Sparkles}>No skills installed yet.</EmptyState>}
          </QueryState>
        </div>
      </Card>
      <DeletedSkills />
    </div>
  );
}

