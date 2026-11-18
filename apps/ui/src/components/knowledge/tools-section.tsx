import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, PaneCard, PaneHeading, Row, pageInput, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { CircleCheck, Wrench } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { toolsApi, type RegistryTool, type ToolCard } from "@/lib/tools-api";
import { confirmAction } from "@/lib/confirm";

function Permissions({ card }: { card: ToolCard }) {
  const { permissions: p, changes: c } = card;
  const rows: [string, string][] = [
    ["Internet", p.network.length ? p.network.join(", ") : "none"],
    ["Folders", p.mounts.length ? p.mounts.map((m) => `${m.path} (${m.access === "rw" ? "read and write" : "read only"})`).join(", ") : "none"],
    ["Environment variables", p.env.length ? p.env.join(", ") : "none"],
    ["Functions", p.functions.join(", ") || "none"],
    ["Limits", Object.entries(p.limits).map(([key, value]) => `${key.replace(/_/g, " ")} ${value}`).join(" · ")],
  ];
  const more = [
    c.network_added.length ? `new internet access to ${c.network_added.join(", ")}` : "",
    c.mounts_added.length ? `new folders ${c.mounts_added.map((m) => `${m.path} (${m.access})`).join(", ")}` : "",
    c.env_added.length ? `new variables ${c.env_added.join(", ")}` : "",
    Object.keys(c.limits_increased).length ? `higher limits (${Object.keys(c.limits_increased).join(", ")})` : "",
  ].filter(Boolean);
  return (
    <>
      <PaneBlock>
        <dl className="grid gap-x-4 gap-y-1 text-callout sm:grid-cols-[10rem_1fr]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </PaneBlock>
      {c.widens && !c.is_new ? (
        <PaneNote role="alert" className="text-warning-text">
          ⚠ This version asks for more than the active one: {more.join("; ")}.
        </PaneNote>
      ) : null}
      {c.has_rw_mount ? <PaneNote className="text-warning-text">⚠ It can change files in a folder you gave it.</PaneNote> : null}
    </>
  );
}

function EnvFields({ card, onSaved }: { card: ToolCard; onSaved: () => Promise<unknown> }) {
  const { busy, run } = useAction({ quiet: true });
  const [values, setValues] = useState<Record<string, string>>({});
  const variables = Object.keys(card.env_set);
  if (variables.length === 0) return null;
  return (
    <>
      <PaneNote>Values this tool needs. Stored encrypted and given only to this tool's container. They are never shown again.</PaneNote>
      {variables.map((variable) => (
        <Row key={variable} label={<span className="break-all font-mono">{variable}</span>} description={<Badge tone={card.env_set[variable] ? "good" : "warn"}>{card.env_set[variable] ? "Set" : "Not set"}</Badge>}>
          <input
            id={`env-${card.name}-${variable}`}
            aria-label={`${variable} value`}
            type="password"
            autoComplete="off"
            className={`${pageInput} w-56`}
            placeholder={card.env_set[variable] ? "Enter a new value to replace it" : "Value"}
            value={values[variable] ?? ""}
            onChange={(event) => setValues({ ...values, [variable]: event.target.value })}
          />
          <Button
            size="page"
            variant="secondary"
            disabled={busy || !(values[variable] ?? "").trim()}
            onClick={async () => {
              if (await run(() => toolsApi.setEnv(card.name, variable, values[variable]), `${variable} saved`)) {
                setValues({ ...values, [variable]: "" });
                await onSaved();
              }
            }}
          >
            Save
          </Button>
          {card.env_set[variable] ? (
            <Button
              size="page"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                if ((await confirmAction(`The tool stops working until you set ${variable} again.`, { title: "Remove stored value?", confirmLabel: "Remove", destructive: true })) && (await run(() => toolsApi.clearEnv(card.name, variable), `${variable} removed`))) await onSaved();
              }}
            >
              Remove
            </Button>
          ) : null}
        </Row>
      ))}
    </>
  );
}

function WaitingCard({ card }: { card: ToolCard }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["supervisor-tools"] });
  const blocked = card.blockers.length > 0;
  return (
    <>
      <Row
        label={<span className="font-semibold">{card.name}</span>}
        description={
          <>
            <span className="mb-0.5 flex flex-wrap items-center gap-2">
              <span>v{card.version}</span>
              <Badge tone={card.changes.is_new ? "neutral" : "warn"}>{card.changes.is_new ? "New" : `Update of v${card.active_version}`}</Badge>
              <Badge>proposed by the agent</Badge>
            </span>
            <span className="block break-words">{card.description}</span>
          </>
        }
      />
      <Permissions card={card} />
      <PaneBlock>
        <ul className="flex flex-wrap gap-1.5">
          {card.tests.map((test) => (
            <li key={test.stage} title={test.detail || undefined}>
              <Badge tone={test.passed ? "good" : "bad"}>{test.stage}</Badge>
            </li>
          ))}
        </ul>
      </PaneBlock>
      <EnvFields card={card} onSaved={refresh} />
      {!card.runs_now ? <PaneNote>It can be approved, but it cannot run yet: its requested permissions are not valid for the sandbox.</PaneNote> : null}
      {blocked ? (
        <PaneNote role="alert" className="text-destructive-text">
          Not approvable yet — missing or failed checks: {card.blockers.join(", ")}.
        </PaneNote>
      ) : null}
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        <Button size="page" variant="secondary" disabled={busy} onClick={async () => (await run(() => toolsApi.reject(card.name), "Tool rejected")) && (await refresh())}>
          Reject
        </Button>
        <Button variant="secondary"
          size="page"
          disabled={busy || blocked}
          onClick={async () => {
            if ((await confirmAction(`The agent will be able to run "${card.name}" with exactly the permissions listed above.`, { title: "Approve tool?", confirmLabel: "Approve" })) && (await run(() => toolsApi.approve(card.name), "Tool approved"))) await refresh();
          }}
        >
          Approve
        </Button>
      </PaneBlock>
    </>
  );
}

function ActiveRow({ tool }: { tool: RegistryTool }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const active = tool.versions.find((version) => version.status === "aktif");
  if (!active) return null;
  const hasPrevious = tool.versions.some((version) => version.status === "diganti");
  return (
    <Row
      label={<span className="font-semibold">{tool.name}</span>}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <span>v{active.version}</span>
          <Badge tone="good">Active</Badge>
        </span>
      }
    >
      <Button
        size="page"
        variant="secondary"
        disabled={busy}
        onClick={async () => {
          const message = `The agent can no longer run "${tool.name}"${hasPrevious ? " (the previous version becomes active again)" : ""}.`;
          if ((await confirmAction(message, { title: "Withdraw tool?", confirmLabel: "Withdraw", destructive: true })) && (await run(() => toolsApi.withdraw(tool.name), "Tool withdrawn"))) await queryClient.invalidateQueries({ queryKey: ["supervisor-tools"] });
        }}
      >
        Withdraw
      </Button>
    </Row>
  );
}

/** `part`: "waiting" = antrean persetujuan tool (tab Waiting); "in-use" = tool agen aktif (tab Installed). */
export function ToolsSection({ part }: { part: "waiting" | "in-use" }) {
  const tools = useQuery({ queryKey: ["supervisor-tools"], queryFn: toolsApi.list, refetchInterval: 8000 });
  const active = tools.data?.tools.filter((tool) => tool.versions.some((version) => version.status === "aktif")) ?? [];
  return (
    <>
      {part === "waiting" ? (
        <>
      <PaneHeading note="Tools the agent wrote for itself. Each was checked and tested in an isolated container; you decide what it may do.">Tools waiting for your approval{tools.data?.waiting.length ? ` (${tools.data.waiting.length})` : ""}</PaneHeading>
      <PaneCard>
        <PaneQuery query={tools}>
          {tools.data && tools.data.waiting.length > 0 ? (
            tools.data.waiting.map((card) => <WaitingCard key={card.name} card={card} />)
          ) : (
            <PaneBlock>
              <EmptyState icon={CircleCheck}>Nothing is waiting.</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
        </>
      ) : (
        <>
      <PaneHeading note="Approved tools run one call at a time in a locked-down container. Withdrawing one takes effect immediately.">Agent tools in use</PaneHeading>
      <PaneCard>
        <PaneQuery query={tools}>
          {active.length > 0 ? (
            active.map((tool) => <ActiveRow key={tool.name} tool={tool} />)
          ) : (
            <PaneBlock>
              <EmptyState icon={Wrench}>No agent-made tools yet.</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
        </>
      )}
    </>
  );
}
