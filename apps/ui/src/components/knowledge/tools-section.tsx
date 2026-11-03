import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Card, QueryState, inputClass, useAction } from "@/components/kit";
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
      <dl className="mt-2 grid gap-x-4 gap-y-1 text-body sm:grid-cols-[10rem_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {c.widens && !c.is_new ? (
        <p role="alert" className="mt-2 rounded-md border border-warning/40 bg-warning-bg p-2 text-footnote text-warning">
          ⚠ This version asks for more than the active one: {more.join("; ")}.
        </p>
      ) : null}
      {c.has_rw_mount ? <p className="mt-2 text-footnote text-warning">⚠ It can change files in a folder you gave it.</p> : null}
    </>
  );
}

function EnvFields({ card, onSaved }: { card: ToolCard; onSaved: () => Promise<unknown> }) {
  const { busy, run } = useAction({ quiet: true });
  const [values, setValues] = useState<Record<string, string>>({});
  const variables = Object.keys(card.env_set);
  if (variables.length === 0) return null;
  return (
    <div className="mt-2 rounded-lg border border-border p-2">
      <p className="text-body font-semibold">Values this tool needs</p>
      <p className="text-footnote text-muted-foreground">Stored encrypted and given only to this tool's container. They are never shown again.</p>
      {variables.map((variable) => (
        <div key={variable} className="mt-2 flex flex-wrap items-center gap-2">
          <label className="w-44 font-mono text-footnote" htmlFor={`env-${card.name}-${variable}`}>{variable}</label>
          <Badge tone={card.env_set[variable] ? "good" : "warn"}>{card.env_set[variable] ? "Set" : "Not set"}</Badge>
          <input
            id={`env-${card.name}-${variable}`}
            type="password"
            autoComplete="off"
            className={`${inputClass} max-w-xs`}
            placeholder={card.env_set[variable] ? "Enter a new value to replace it" : "Value"}
            value={values[variable] ?? ""}
            onChange={(event) => setValues({ ...values, [variable]: event.target.value })}
          />
          <Button
            size="sm"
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
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                if ((await confirmAction(`The tool stops working until you set ${variable} again.`, { title: "Remove stored value?", confirmLabel: "Remove", destructive: true })) && (await run(() => toolsApi.clearEnv(card.name, variable), `${variable} removed`))) await onSaved();
              }}
            >
              Remove
            </Button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function WaitingCard({ card }: { card: ToolCard }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["supervisor-tools"] });
  const blocked = card.blockers.length > 0;
  return (
    <li className="py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{card.name}</span>
        <span className="text-footnote text-muted-foreground">v{card.version}</span>
        <Badge tone={card.changes.is_new ? "neutral" : "warn"}>{card.changes.is_new ? "New" : `Update of v${card.active_version}`}</Badge>
        <Badge>proposed by the agent</Badge>
      </div>
      <p className="mt-1 text-body text-muted-foreground">{card.description}</p>
      <Permissions card={card} />
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {card.tests.map((test) => (
          <li key={test.stage} title={test.detail || undefined}>
            <Badge tone={test.passed ? "good" : "bad"}>{test.stage}</Badge>
          </li>
        ))}
      </ul>
      <EnvFields card={card} onSaved={refresh} />
      {!card.runs_now ? <p className="mt-2 text-footnote text-muted-foreground">It can be approved, but it cannot run yet: its requested permissions are not valid for the sandbox.</p> : null}
      {blocked ? (
        <p role="alert" className="mt-2 text-footnote text-destructive-text">
          Not approvable yet — missing or failed checks: {card.blockers.join(", ")}.
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy || blocked}
          onClick={async () => {
            if ((await confirmAction(`The agent will be able to run "${card.name}" with exactly the permissions listed above.`, { title: "Approve tool?", confirmLabel: "Approve" })) && (await run(() => toolsApi.approve(card.name), "Tool approved"))) await refresh();
          }}
        >
          Approve
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => toolsApi.reject(card.name), "Tool rejected")) && (await refresh())}>
          Reject
        </Button>
      </div>
    </li>
  );
}

function ActiveRow({ tool }: { tool: RegistryTool }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const active = tool.versions.find((version) => version.status === "aktif");
  if (!active) return null;
  const hasPrevious = tool.versions.some((version) => version.status === "diganti");
  return (
    <li className="flex flex-wrap items-center gap-2 py-3 first:pt-0">
      <span className="font-semibold">{tool.name}</span>
      <span className="text-footnote text-muted-foreground">v{active.version}</span>
      <Badge tone="good">Active</Badge>
      <Button
        size="sm"
        variant="secondary"
        className="ml-auto"
        disabled={busy}
        onClick={async () => {
          const message = `The agent can no longer run "${tool.name}"${hasPrevious ? " (the previous version becomes active again)" : ""}.`;
          if ((await confirmAction(message, { title: "Withdraw tool?", confirmLabel: "Withdraw", destructive: true })) && (await run(() => toolsApi.withdraw(tool.name), "Tool withdrawn"))) await queryClient.invalidateQueries({ queryKey: ["supervisor-tools"] });
        }}
      >
        Withdraw
      </Button>
    </li>
  );
}

export function ToolsSection() {
  const tools = useQuery({ queryKey: ["supervisor-tools"], queryFn: toolsApi.list, refetchInterval: 8000 });
  const active = tools.data?.tools.filter((tool) => tool.versions.some((version) => version.status === "aktif")) ?? [];
  return (
    <>
      <Card
        title={`Tools waiting for your approval${tools.data?.waiting.length ? ` (${tools.data.waiting.length})` : ""}`}
        description="Tools the agent wrote for itself. Each one was already checked and tested in an isolated container; you decide what it may do."
      >
        <QueryState query={tools}>
          {tools.data && tools.data.waiting.length > 0 ? <ul className="divide-y divide-border">{tools.data.waiting.map((card) => <WaitingCard key={card.name} card={card} />)}</ul> : <EmptyState icon={CircleCheck}>Nothing is waiting.</EmptyState>}
        </QueryState>
      </Card>
      <Card title="Agent tools in use" description="Approved tools run one call at a time in a locked-down container. Withdrawing one takes effect immediately.">
        <QueryState query={tools}>
          {active.length > 0 ? <ul className="divide-y divide-border">{active.map((tool) => <ActiveRow key={tool.name} tool={tool} />)}</ul> : <EmptyState icon={Wrench}>No agent-made tools yet.</EmptyState>}
        </QueryState>
      </Card>
    </>
  );
}
