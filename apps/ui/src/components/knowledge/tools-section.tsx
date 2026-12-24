import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Row, pageInput, useAction } from "@/components/kit";
import { PaneBlock, PaneNote } from "@/components/settings/pane-form";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";
import { toolsApi, type ToolCard } from "@/lib/tools-api";
import { confirmAction } from "@/lib/confirm";

export function Permissions({ card }: { card: { permissions: ToolCard["permissions"]; changes?: ToolCard["changes"] } }) {
  const { permissions: p, changes: c } = card;
  const rows: [string, string][] = [
    ["Internet", p.network.length ? p.network.join(", ") : "none"],
    ["Folders", p.mounts.length ? p.mounts.map((m) => `${m.path} (${m.access === "rw" ? "read and write" : "read only"})`).join(", ") : "none"],
    ["Environment variables", p.env.length ? p.env.join(", ") : "none"],
    ["Functions", p.functions.join(", ") || "none"],
    ["Limits", Object.entries(p.limits).map(([key, value]) => `${key.replace(/_/g, " ")} ${value}`).join(" · ")],
  ];
  const more = c ? [
    c.network_added.length ? `new internet access to ${c.network_added.join(", ")}` : "",
    c.mounts_added.length ? `new folders ${c.mounts_added.map((m) => `${m.path} (${m.access})`).join(", ")}` : "",
    c.env_added.length ? `new variables ${c.env_added.join(", ")}` : "",
    Object.keys(c.limits_increased).length ? `higher limits (${Object.keys(c.limits_increased).join(", ")})` : "",
  ].filter(Boolean) : [];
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
      {c?.widens && !c.is_new ? (
        <PaneNote role="alert" className="text-warning-text">
          ⚠ This version asks for more than the active one: {more.join("; ")}.
        </PaneNote>
      ) : null}
      {c?.has_rw_mount ? <PaneNote className="text-warning-text">⚠ It can change files in a folder you gave it.</PaneNote> : null}
    </>
  );
}

function EnvFields({ card, onSaved }: { card: ToolCard; onSaved: () => Promise<unknown> }) {
  const { busy, run } = useAction({ quiet: true });
  const [values, setValues] = useState<Record<string, string>>({});
  const variables = Object.keys(card.env_set);
  useUnsavedPrompt(Object.values(values).some((value) => value.trim()));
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
            size={28}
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
              size={28}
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

/** Nama tahap pipeline (`supervisor/pipeline.py`) untuk tampilan saja; kode yang tidak dikenal tampil apa adanya. */
const CHECK_LABELS: Record<string, string> = {
  "gerbang:layout": "Layout",
  "gerbang:manifest": "Manifest",
  "gerbang:code": "Code",
  "gerbang:dependencies": "Dependency rules",
  "gerbang:tests": "Test files",
  "gerbang:name": "Name",
  "gerbang:secrets": "Secrets",
  "gerbang:injection": "Injection",
  "gerbang:kontainer": "Container",
  dependensi: "Dependencies",
  "uji-fungsi": "Function tests",
  penilai: "Reviewer",
  "uji-independen": "Independent tests",
};
const checkLabel = (stage: string) => CHECK_LABELS[stage] ?? stage;

export function WaitingCard({ card, onDone }: { card: ToolCard; onDone?: () => unknown }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["supervisor-tools"] });
  const decided = async () => {
    await onDone?.();
    await refresh();
  };
  const blocked = card.blockers.length > 0;
  return (
    <>
      <Row
        label={<span className="font-semibold">{card.name}</span>}
        description={
          <>
            <span className="mb-0.5 flex flex-wrap items-center gap-2">
              <Badge>Tool</Badge>
              <span>{card.changes.is_new ? "New" : `Update of v${card.active_version}`} · v{card.version} · proposed by Works</span>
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
              <Badge tone={test.passed ? "good" : "bad"}>{test.passed ? checkLabel(test.stage) : `${checkLabel(test.stage)} failed`}</Badge>
            </li>
          ))}
        </ul>
      </PaneBlock>
      <EnvFields card={card} onSaved={refresh} />
      {!card.runs_now ? <PaneNote>It can be approved, but it cannot run yet: its requested permissions are not valid for the sandbox.</PaneNote> : null}
      {blocked ? (
        <PaneNote role="alert" className="text-destructive-text">
          Not approvable yet — missing or failed checks: {card.blockers.map(checkLabel).join(", ")}.
        </PaneNote>
      ) : null}
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => toolsApi.reject(card.name), "Tool rejected")) && (await decided())}>
          Reject
        </Button>
        <Button variant="secondary"
          size={28}
          disabled={busy || blocked}
          onClick={async () => {
            if ((await confirmAction(`Works will be able to run "${card.name}" with exactly the permissions listed above.`, { title: "Approve tool?", confirmLabel: "Approve" })) && (await run(() => toolsApi.approve(card.name), "Tool approved"))) await decided();
          }}
        >
          Approve
        </Button>
      </PaneBlock>
    </>
  );
}
