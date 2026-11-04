import { ToolHooksCard } from "@/components/settings/tool-hooks-card";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Badge, Card, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { SwitchRow } from "@/components/ui/switch";
import { confirmAction } from "@/lib/confirm";
import { LearningCard } from "@/components/settings/learning-card";
import { approvalsApi, type ApprovalRule } from "@/lib/settings-api";

const TOOL_LABEL: Record<ApprovalRule["tool"], string> = { run_shell: "Shell command", file: "File change", mcp_call: "MCP call" };
const TOOL_HINT: Record<ApprovalRule["tool"], string> = {
  run_shell: "Matched against the command text.",
  file: "Matched against each file path. An allow rule needs every path to match.",
  mcp_call: "Matched against server:tool.",
};

function RulesCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["approval-policy"], queryFn: approvalsApi.get });
  const { busy, run } = useAction();
  const [action, setAction] = useState<ApprovalRule["action"]>("allow");
  const [tool, setTool] = useState<ApprovalRule["tool"]>("run_shell");
  const [pattern, setPattern] = useState("");
  const [note, setNote] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["approval-policy"] });

  return (
    <Card title="Rules" description="Allow rules run matching actions without asking. Deny rules always refuse them and win over allow rules. Patterns are regular expressions, case-insensitive.">
      <QueryState query={query}>
        {query.data && query.data.rules.length > 0 ? (
          <ul className="mb-4 divide-y divide-border">
            {query.data.rules.map((rule) => (
              <li key={rule.id} className="flex flex-wrap items-center gap-2 py-3 first:pt-0">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 text-body">
                    <Badge tone={rule.action === "allow" ? "good" : "bad"}>{rule.action === "allow" ? "Allow" : "Deny"}</Badge>
                    <span className="text-muted-foreground">{TOOL_LABEL[rule.tool]}</span>
                  </p>
                  <p className="mt-1 break-all font-mono text-body">{rule.pattern}</p>
                  {rule.note ? <p className="text-footnote text-muted-foreground">{rule.note}</p> : null}
                </div>
                <SwitchRow label="Enabled" checked={rule.enabled} disabled={busy} onCheckedChange={async (enabled) => (await run(() => approvalsApi.setEnabled(rule.id, enabled))) && (await refresh())} />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if ((await confirmAction(`The rule "${rule.pattern}" is deleted. Matching actions will ask for approval again.`, { title: "Delete this rule?", confirmLabel: "Delete", destructive: true })) && (await run(() => approvalsApi.removeRule(rule.id), "Rule deleted"))) await refresh();
                  }}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mb-4">
            <EmptyState icon={ShieldCheck}>No rules yet. Every shell command and file change asks first.</EmptyState>
          </div>
        )}
        <form
          className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run(() => approvalsApi.addRule({ action, tool, pattern: pattern.trim(), note: note.trim() }), "Rule added")) {
              setPattern("");
              setNote("");
              await refresh();
            }
          }}
        >
          <SegmentedControl label="Rule action" value={action} onChange={setAction} options={[{ value: "allow", label: "Allow" }, { value: "deny", label: "Deny" }]} />
          <SegmentedControl label="Rule applies to" value={tool} onChange={setTool} options={[{ value: "run_shell", label: "Shell command" }, { value: "file", label: "File change" }, { value: "mcp_call", label: "MCP call" }]} />
          <Field label="Pattern" hint={TOOL_HINT[tool]} className="sm:col-span-2">
            <input className={`${inputClass} font-mono`} value={pattern} maxLength={300} onChange={(event) => setPattern(event.target.value)} placeholder="^git (status|diff)" />
          </Field>
          <Field label="Note (optional)" className="sm:col-span-2">
            <input className={inputClass} value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Button type="submit" variant="secondary" disabled={busy || pattern.trim() === ""}>
              Add rule
            </Button>
          </div>
        </form>
      </QueryState>
    </Card>
  );
}

function BehaviourCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["approval-policy"], queryFn: approvalsApi.get });
  const { busy, run } = useAction();
  const [value, setValue] = useState<string | null>(null);
  const shown = value ?? String(query.data?.settings.timeout_minutes ?? 10);
  const parsed = Number(shown);
  const invalid = !Number.isInteger(parsed) || parsed < 1 || parsed > 1440;
  const count = query.data?.session_allowances ?? 0;

  return (
    <Card title="Approval requests" description="An approval card that is answered after the time limit is refused and nothing runs.">
      <QueryState query={query}>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run(() => approvalsApi.saveTimeout(parsed), "Time limit saved")) {
              setValue(null);
              await queryClient.invalidateQueries({ queryKey: ["approval-policy"] });
            }
          }}
        >
          <Field label="Time limit (minutes)" hint={invalid ? "Enter a whole number from 1 to 1440." : "Default is 10."} className="flex-1 basis-56">
            <input className={inputClass} value={shown} inputMode="numeric" onChange={(event) => setValue(event.target.value)} />
          </Field>
          <Button type="submit" variant="secondary" disabled={busy || invalid || value === null}>
            Save
          </Button>
        </form>
        <div className="mt-4 border-t border-border pt-4">
          <SwitchRow
            label="Smart approval"
            checked={query.data?.settings.smart_approval ?? false}
            disabled={busy}
            onCheckedChange={async (enabled) => (await run(() => approvalsApi.setSmart(enabled), enabled ? "Smart approval on" : "Smart approval off")) && (await queryClient.invalidateQueries({ queryKey: ["approval-policy"] }))}
          />
          <p className="text-footnote text-muted-foreground">
            Off by default. When on, the Light model role judges simple shell commands and file changes, and only low-risk ones run without asking. Risky commands, anything the model is unsure about, MCP calls, always-blocked actions and deny rules still follow the normal rules. Every automatic approval is recorded in the audit log.
          </p>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <p className="min-w-0 flex-1 basis-56 text-body text-muted-foreground">
            {count === 1 ? "1 session approval" : `${count} session approvals`} active. They last until Works closes.
          </p>
          <Button
            variant="secondary"
            disabled={busy || count === 0}
            onClick={async () => (await run(() => approvalsApi.clearSession(), "Session approvals cleared")) && (await queryClient.invalidateQueries({ queryKey: ["approval-policy"] }))}
          >
            Clear session approvals
          </Button>
        </div>
      </QueryState>
    </Card>
  );
}

function BlocklistCard() {
  const query = useQuery({ queryKey: ["approval-policy"], queryFn: approvalsApi.get });
  return (
    <Card title="Always blocked" description="These actions are refused whatever you approve, and no rule can allow them.">
      <QueryState query={query}>
        <ul className="divide-y divide-border">
          {(query.data?.blocklist ?? []).map((item) => (
            <li key={item.id} className="flex items-start gap-2 py-2 text-body first:pt-0 last:pb-0">
              <Lock aria-hidden="true" className="icon-md mt-0.5 shrink-0 text-muted-foreground" />
              <span>{item.description}</span>
            </li>
          ))}
        </ul>
      </QueryState>
    </Card>
  );
}

export function ApprovalsSection() {
  return (
    <div className="flex flex-col gap-4">
      <BehaviourCard />
      <RulesCard />
      <LearningCard />
      <ToolHooksCard />
      <BlocklistCard />
    </div>
  );
}
