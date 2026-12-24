import type { ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { CodeView } from "@/components/code-view";
import { Badge, PaneCard, Row, useAction } from "@/components/kit";
import { FromCatalogCard } from "@/components/knowledge/catalog-tab";
import { GoneCard, LoadingCard, SkillsToolsShell } from "@/components/knowledge/skills-tools-shell";
import { catalogRowOf, connectorOf, pluginsQuery, useApprovedItems, useRemoveFromCatalog, skillState, toolState, useToolItems, type ToolItem } from "@/components/knowledge/skills-tools-data";
import { Permissions } from "@/components/knowledge/tools-section";
import { BrandLogo } from "@/components/provider-logo";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { PluginComponents } from "@/components/settings/plugins-section";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { confirmAction } from "@/lib/confirm";
import { skillsApi, type Skill } from "@/lib/knowledge-api";
import { pluginsApi } from "@/lib/plugins-api";
import { TOOL_DESCRIPTIONS, toolLabel } from "@/lib/tool-descriptions";
import { toolsApi } from "@/lib/tools-api";

export type DetailKind = "skill" | "plugin" | "tool" | "connector";

/** Aksi hapus, selalu kartu terakhir. */
function DangerCard({ title, button, description, busy, onClick, children }: { title: string; button: string; description: string; busy: boolean; onClick: () => void; children?: ReactNode }) {
  return (
    <PaneCard title={title}>
      {children}
      <Row label={button} description={description}>
        <Button size={28} variant="destructive" disabled={busy} onClick={onClick}>
          {button}
        </Button>
      </Row>
    </PaneCard>
  );
}

function SkillDetail({ skill }: { skill: Skill }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const detail = useQuery({ queryKey: ["skill", skill.name, skill.revision], queryFn: () => skillsApi.detail(skill.name) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["skills"] });
  const approved = useApprovedItems();
  const catalog = useRemoveFromCatalog();
  const row = catalogRowOf(approved.data ?? [], skill);

  return (
    <>
      <PaneCard title="Skill" badge={<Badge tone={skill.tampered ? "bad" : skill.enabled ? "good" : "neutral"}>{skillState(skill)}</Badge>}>
        {skill.tampered ? (
          <PaneNote role="alert" className="text-destructive-text">
            The files no longer match what you approved, so Works cannot use this skill. Roll back or reinstall it.
          </PaneNote>
        ) : null}
        <Row label="Enabled" description={skill.description}>
          <Switch
            aria-label="Enabled"
            checked={skill.enabled}
            disabled={busy}
            onCheckedChange={async (enabled) => {
              if (await run(() => skillsApi.setEnabled(skill.name, enabled), enabled ? "Skill turned on" : "Skill turned off")) await refresh();
            }}
          />
        </Row>
        <Row label="Use" description={`Used ${skill.use_count}× · worked ${skill.success_count} · failed ${skill.fail_count}`} />
        <Row label="Source" description={<span className="break-all">{skill.origin ? `${skill.source} · ${skill.origin}` : skill.source}</span>} />
        <Row label="Asks for tools" description={skill.requested_tools.length ? `${skill.requested_tools.join(", ")} (a request only; it does not grant any permission).` : "None."} />
      </PaneCard>
      <PaneCard title="Instructions">
        <PaneQuery query={detail}>
          <PaneBlock>
            <CodeView code={detail.data?.content?.instructions ?? "(empty)"} language="markdown" wrap variant="compact" maxHeight="18rem" label="SKILL.md" className="rounded-md" />
          </PaneBlock>
        </PaneQuery>
      </PaneCard>
      {row ? <FromCatalogCard item={row} /> : null}
      <PaneCard title="Versions">
        <Row label={`Revision ${skill.revision} (current)`}>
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
        </Row>
        <PaneQuery query={detail}>
          {detail.data?.versions?.length ? detail.data.versions.map((version) => <Row key={version.revision} label={`Revision ${version.revision} (kept for roll back)`} />) : <PaneNote>No earlier versions are kept yet.</PaneNote>}
        </PaneQuery>
      </PaneCard>
      <DangerCard
        title="Delete"
        button="Delete skill"
        description="Deleted with its history."
        busy={busy}
        onClick={async () => {
          if (!(await confirmAction(`"${skill.name}" is deleted with its history.`, { title: "Delete skill?", confirmLabel: "Delete", destructive: true }))) return;
          if (!(await run(() => skillsApi.remove(skill.name), "Skill deleted"))) return;
          void navigate({ to: "/skills-tools" });
          await refresh();
        }}
      >
        {row ? (
          <Row label="Remove from catalog" description="The skill stays installed; the catalog forgets it.">
            <Button size={28} variant="destructive" disabled={catalog.busy} onClick={() => void catalog.remove(row.id)}>
              Remove from catalog
            </Button>
          </Row>
        ) : null}
      </DangerCard>
    </>
  );
}

function SkillPage({ name }: { name: string }) {
  const skills = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list });
  const skill = skills.data?.find((item) => item.name === name);
  if (skills.isPending || skills.isError) return <LoadingCard query={skills} />;
  return skill ? <SkillDetail skill={skill} /> : <GoneCard message="This skill is not installed." />;
}

function PluginPage({ name }: { name: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const plugins = useQuery(pluginsQuery);
  const plugin = plugins.data?.installed.find((item) => item.name === name);
  if (plugins.isPending || plugins.isError) return <LoadingCard query={plugins} />;
  if (!plugin) return <GoneCard message="This plugin is not installed." />;
  return (
    <>
      <PaneCard title="Plugin" icon={<BrandLogo name={plugin.name} />}>
        <Row label={plugin.name} description={`${plugin.version}${plugin.license ? ` · ${plugin.license}` : ""}`} />
        {plugin.description ? <PaneNote>{plugin.description}</PaneNote> : null}
        {plugin.origin ? <PaneNote className="break-all">From {plugin.origin}</PaneNote> : null}
        <PaneBlock>
          <PluginComponents components={plugin.components} />
        </PaneBlock>
      </PaneCard>
      <DangerCard
        title="Remove"
        button="Remove plugin"
        description="Its skills and connectors are removed with it."
        busy={busy}
        onClick={async () => {
          if (!(await confirmAction(`${plugin.name} is removed along with its skills and connectors.`, { title: "Remove plugin?", confirmLabel: "Remove", destructive: true }))) return;
          if (!(await run(() => pluginsApi.remove(plugin.name), "Plugin removed"))) return;
          void navigate({ to: "/skills-tools" });
          await Promise.all(["plugins", "skills", "mcp-servers", "tools-catalog"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
        }}
      />
    </>
  );
}

/** Tool buatan Works: izin dan hasil pemeriksaan versi aktif, lalu versi, lalu Withdraw. */
function MadeTool({ item }: { item: ToolItem }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const versions = item.made!.versions;
  const active = versions.find((version) => version.status === "aktif")!;
  const hasPrevious = versions.some((version) => version.status === "diganti");
  const manifest = active.manifest;
  return (
    <>
      <PaneCard title="Tool" badge={<Badge tone="good">Active</Badge>} note="Approved tools run one call at a time in a locked-down container. Withdrawing one takes effect immediately.">
        <Row label="Version">
          <span>v{active.version}</span>
        </Row>
        {manifest?.description ? <PaneNote className="break-words">{manifest.description}</PaneNote> : null}
      </PaneCard>
      {manifest ? (
        <PaneCard title="Permissions">
          <Permissions
            card={{
              permissions: {
                network: manifest.network ?? [],
                mounts: manifest.mounts ?? [],
                env: manifest.env ?? [],
                // Sama dengan DEFAULT_LIMITS di supervisor/manifest.py.
                limits: { cpu: manifest.cpu ?? 0.5, memory_mb: manifest.memory_mb ?? 128, timeout_seconds: manifest.timeout_seconds ?? 30 },
                functions: (manifest.functions ?? []).map((entry) => entry.name),
              },
            }}
          />
        </PaneCard>
      ) : null}
      {active.tests?.length ? (
        <PaneCard title="Checks">
          <PaneBlock>
            <ul className="flex flex-wrap gap-1.5">
              {active.tests.map((test) => (
                <li key={test.stage} title={test.detail || undefined}>
                  <Badge tone={test.passed ? "good" : "bad"}>{test.stage}</Badge>
                </li>
              ))}
            </ul>
          </PaneBlock>
        </PaneCard>
      ) : null}
      <DangerCard
        title="Withdraw"
        button="Withdraw tool"
        description={hasPrevious ? "The previous version becomes active again." : "Works can no longer run it."}
        busy={busy}
        onClick={async () => {
          const message = `Works can no longer run "${item.name}"${hasPrevious ? " (the previous version becomes active again)" : ""}.`;
          if (!(await confirmAction(message, { title: "Withdraw tool?", confirmLabel: "Withdraw", destructive: true }))) return;
          if (!(await run(() => toolsApi.withdraw(item.name), "Tool withdrawn"))) return;
          void navigate({ to: "/skills-tools" });
          await Promise.all(["supervisor-tools", "tools-catalog"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
        }}
      />
    </>
  );
}

function ToolPage({ name }: { name: string }) {
  const { items, queries } = useToolItems();
  const item = items.find((entry) => entry.name === name);
  if (!item) {
    const waiting = queries.find((query) => query.isPending) ?? queries.find((query) => query.isError);
    return waiting ? <LoadingCard query={waiting} /> : <GoneCard message="This tool is not available." />;
  }
  if (item.made) return <MadeTool item={item} />;
  return (
    <PaneCard title="Details">
      <Row label="Tool id" description={<span className="break-all font-mono">{item.name}</span>} />
      <Row label="Source" description={toolState(item)} />
      {item.description || TOOL_DESCRIPTIONS[item.name] ? <Row label="What it does" description={item.description || TOOL_DESCRIPTIONS[item.name]} /> : null}
      <Row label="Approval" description={item.approval ? "Always asks you before it runs." : "Runs without asking."} />
      <Row label="Who can use it" description="Set per team and bot in Settings › Teams & bots." />
    </PaneCard>
  );
}

function ConnectorPage({ name }: { name: string }) {
  const navigate = useNavigate();
  const { items, queries } = useToolItems();
  const tools = items.filter((item) => connectorOf(item) === name);
  if (!tools.length) {
    const waiting = queries.find((query) => query.isPending) ?? queries.find((query) => query.isError);
    return waiting ? <LoadingCard query={waiting} /> : <GoneCard message="This connector has no tools right now." />;
  }
  return (
    <>
      <PaneCard title="Tools" note="Connectors are managed in Settings › Access.">
        {tools.map((item) => (
          <Row key={item.name} label={toolLabel(item.name.slice(name.length + 2), item.name)} onClick={() => void navigate({ to: "/skills-tools/$kind/$name", params: { kind: "tool", name: item.name } })} />
        ))}
      </PaneCard>
      <PaneCard>
        <Row label="Manage this connector" description="Sign in, turn off, or remove it.">
          <Button size={28} variant="secondary" onClick={() => void navigate({ to: "/settings", search: { section: "access" } })}>
            Open Settings
          </Button>
        </Row>
      </PaneCard>
    </>
  );
}

const PAGES = { skill: SkillPage, plugin: PluginPage, tool: ToolPage, connector: ConnectorPage };

export function SkillsToolsDetail({ kind, name }: { kind: string; name: string }) {
  const Page = Object.hasOwn(PAGES, kind) ? PAGES[kind as DetailKind] : null;
  return <SkillsToolsShell title={name}>{Page ? <Page key={name} name={name} /> : <GoneCard message="This page does not exist." />}</SkillsToolsShell>;
}
