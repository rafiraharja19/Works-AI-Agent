import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { Badge, FormRow, PaneCard, QueryState, Row, inputClass, useAction } from "@/components/kit";
import { PANE_SELECT } from "@/components/settings/pane-form";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useDeveloperMode } from "@/components/settings/diagnostics-section";
import { MATCH_LABEL, SUBJECT, buildPattern, describePattern, matchesAllowed, type RuleMatch } from "@/lib/approval-rule";
import { confirmAction } from "@/lib/confirm";
import { approvalsApi, type ApprovalRule } from "@/lib/settings-api";

const TOOL_LABEL: Record<ApprovalRule["tool"], string> = { run_shell: "Shell command", file: "File change", mcp_call: "MCP call" };
const TOOL_HINT: Record<ApprovalRule["tool"], string> = {
  run_shell: "Matched against the command text.",
  file: "Matched against each file path. An allow rule needs every path to match.",
  mcp_call: "Matched against server:tool.",
};

function RulePattern({ rule, dev }: { rule: ApprovalRule; dev: boolean }) {
  const parsed = describePattern(rule.action, rule.tool, rule.pattern);
  if (!parsed) return <p className="mt-1 break-all font-mono text-body">{rule.pattern}</p>;
  return (
    <>
      <p className="mt-1 break-all text-body">
        {SUBJECT[rule.tool]} {MATCH_LABEL[parsed.match]} <code className="font-mono">{parsed.text}</code>
      </p>
      {dev ? <p className="break-all font-mono text-footnote text-muted-foreground">{rule.pattern}</p> : null}
    </>
  );
}

const SEARCH_MIN_ROWS = 10; // aturan 13e: kolom cari hanya bila daftar > 10 baris

function RulesCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["approval-policy"], queryFn: approvalsApi.get });
  const { busy, run } = useAction();
  const [action, setAction] = useState<ApprovalRule["action"]>("allow");
  const [tool, setTool] = useState<ApprovalRule["tool"]>("run_shell");
  const dev = useDeveloperMode(); // regex mentah hanya di mode lanjutan (Developer mode)
  const [matchChoice, setMatchChoice] = useState<RuleMatch | "regex">("starts");
  const [pattern, setPattern] = useState("");
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [toolFilter, setToolFilter] = useState("all");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["approval-policy"] });
  const allowedMatches = matchesAllowed(action, tool);
  const match: RuleMatch | "regex" = matchChoice === "regex" ? (dev ? "regex" : "starts") : allowedMatches.includes(matchChoice) ? matchChoice : "starts";
  const finalPattern = match === "regex" ? pattern.trim() : pattern.trim() === "" ? "" : buildPattern(action, tool, match, pattern);
  const tooLong = finalPattern.length > 300;
  const all = query.data?.rules ?? [];
  const needle = search.trim().toLowerCase();
  const shown = all.filter(
    (rule) =>
      (actionFilter === "all" || rule.action === actionFilter) &&
      (toolFilter === "all" || rule.tool === toolFilter) &&
      (rule.pattern + " " + rule.note).toLowerCase().includes(needle),
  );

  return (
    <PaneCard
      title="Rules"
      actions={
        <Button variant="primary" size={24} aria-expanded={adding} aria-controls="rule-form" onClick={() => setAdding((open) => !open)}>
          Add rule
        </Button>
      }
    >
      <QueryState query={query}>
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">Allow rules run matching actions without asking. Deny rules always refuse them and win over allow rules. Matching ignores upper and lower case.</p>
        {all.length > SEARCH_MIN_ROWS ? (
          <div className="border-t-[0.5px] border-border px-3.5 py-2">
            <ListToolbar
              query={search}
              onQueryChange={setSearch}
              searchLabel="Search rules"
              placeholder="Search rules…"
              count={`${shown.length} of ${all.length}`}
              filter={{
                groups: [
                  { label: "Action", value: actionFilter, onChange: setActionFilter, all: "all", options: [{ value: "all", label: "All" }, { value: "allow", label: "Allow" }, { value: "deny", label: "Deny" }] },
                  { label: "Applies to", value: toolFilter, onChange: setToolFilter, all: "all", options: [{ value: "all", label: "All" }, ...Object.entries(TOOL_LABEL).map(([value, label]) => ({ value, label }))] },
                ],
              }}
            />
          </div>
        ) : null}
        {all.length > 0 && shown.length === 0 ? (
          <p className="border-t-[0.5px] border-border px-3.5 py-3 text-callout text-muted-foreground">No results</p>
        ) : all.length > 0 ? (
          <ul>
            {shown.map((rule) => (
              <li key={rule.id} className="flex flex-wrap items-center gap-2 border-t-[0.5px] border-border px-3.5 py-[9px]">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 text-body">
                    <Badge tone={rule.action === "allow" ? "good" : "bad"}>{rule.action === "allow" ? "Allow" : "Deny"}</Badge>
                    <span className="text-muted-foreground">{TOOL_LABEL[rule.tool]}</span>
                  </p>
                  <RulePattern rule={rule} dev={dev} />
                  {rule.note ? <p className="text-footnote text-muted-foreground">{rule.note}</p> : null}
                </div>
                <Switch aria-label="Enabled" checked={rule.enabled} disabled={busy} onCheckedChange={async (enabled) => (await run(() => approvalsApi.setEnabled(rule.id, enabled))) && (await refresh())} />
                <Button
                  size={24}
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
          <div className="border-t-[0.5px] border-border px-3.5 py-3">
            <EmptyState icon={ShieldCheck}>No rules yet. Every shell command and file change asks first.</EmptyState>
          </div>
        )}
        {adding ? (
        <form
          id="rule-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run(() => approvalsApi.addRule({ action, tool, pattern: finalPattern, note: note.trim() }), "Rule added")) {
              setPattern("");
              setNote("");
              setAdding(false);
              await refresh();
            }
          }}
        >
          <Row label="Rule action">
            <Select aria-label="Rule action" className={PANE_SELECT} value={action} onValueChange={(next) => setAction(next as typeof action)} options={[{ value: "allow", label: "Allow" }, { value: "deny", label: "Deny" }]} />
          </Row>
          <Row label="Rule applies to">
            <Select aria-label="Rule applies to" className={PANE_SELECT} value={tool} onValueChange={(next) => setTool(next as typeof tool)} options={[{ value: "run_shell", label: "Shell command" }, { value: "file", label: "File change" }, { value: "mcp_call", label: "MCP call" }]} />
          </Row>
          <Row label="Match">
            <Select
              aria-label="Match"
              value={match}
              onValueChange={(value) => setMatchChoice(value as RuleMatch | "regex")}
              options={[...allowedMatches.map((item) => ({ value: item, label: `${SUBJECT[tool]} ${MATCH_LABEL[item]}` })), ...(dev ? [{ value: "regex", label: "Regular expression" }] : [])]}
            />
          </Row>
          <FormRow label={match === "regex" ? "Pattern" : SUBJECT[tool]} description={match === "regex" ? TOOL_HINT[tool] : `${TOOL_HINT[tool]}${action === "allow" && tool === "run_shell" ? " Commands that chain others (; & | > <) still ask." : ""}`} htmlFor="rule-pattern">
            <input id="rule-pattern" className={`${inputClass} font-mono`} value={pattern} maxLength={300} onChange={(event) => setPattern(event.target.value)} placeholder={match === "regex" ? "^git (status|diff)" : tool === "run_shell" ? "git status" : tool === "file" ? "D:\\Projects" : "github:"} />
            {dev && match !== "regex" && finalPattern ? <p className="mt-1 break-all font-mono text-footnote text-muted-foreground">{finalPattern}</p> : null}
            {tooLong ? <p className="mt-1 text-footnote text-destructive-text">This is too long for a rule. Shorten it.</p> : null}
          </FormRow>
          <FormRow label="Note (optional)" htmlFor="rule-note">
            <input id="rule-note" className={inputClass} value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} />
          </FormRow>
          <div className="flex justify-end border-t-[0.5px] border-border px-3.5 py-[9px]">
            <Button size={24} type="button" variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button size={24} type="submit" variant="secondary" className="ml-2" disabled={busy || finalPattern === "" || tooLong}>
              Save rule
            </Button>
          </div>
        </form>
        ) : null}
      </QueryState>
    </PaneCard>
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
    <PaneCard title="Approval requests">
      <QueryState query={query}>
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">An approval card that is answered after the time limit is refused and nothing runs.</p>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run(() => approvalsApi.saveTimeout(parsed), "Time limit saved")) {
              setValue(null);
              await queryClient.invalidateQueries({ queryKey: ["approval-policy"] });
            }
          }}
        >
          <Row label="Time limit (minutes)" description={invalid ? "Enter a whole number from 1 to 1440." : "Default is 10."} htmlFor="approval-timeout">
            <input id="approval-timeout" className={`${inputClass} w-24`} value={shown} inputMode="numeric" onChange={(event) => setValue(event.target.value)} />
            <Button size={24} type="submit" variant="secondary" disabled={busy || invalid || value === null}>
              Save
            </Button>
          </Row>
        </form>
        <Row
          label="Smart approval"
          description="Off by default. When on, the model set for “Fast tasks” judges simple shell commands and file changes, and only low-risk ones run without asking. Risky commands, anything the model is unsure about, MCP calls, always-blocked actions and deny rules still follow the normal rules. Every automatic approval is recorded in the audit log."
        >
          <Switch
            aria-label="Smart approval"
            checked={query.data?.settings.smart_approval ?? false}
            disabled={busy}
            onCheckedChange={async (enabled) => (await run(() => approvalsApi.setSmart(enabled), enabled ? "Smart approval on" : "Smart approval off")) && (await queryClient.invalidateQueries({ queryKey: ["approval-policy"] }))}
          />
        </Row>
        <Row label="Session approvals" description={`${count === 1 ? "1 session approval" : `${count} session approvals`} active. They last until Works closes.`}>
          <Button size={24}
            variant="secondary"
            disabled={busy || count === 0}
            onClick={async () => (await run(() => approvalsApi.clearSession(), "Session approvals cleared")) && (await queryClient.invalidateQueries({ queryKey: ["approval-policy"] }))}
          >
            Clear session approvals
          </Button>
        </Row>
      </QueryState>
    </PaneCard>
  );
}

function BlocklistCard() {
  const query = useQuery({ queryKey: ["approval-policy"], queryFn: approvalsApi.get });
  return (
    <PaneCard title="Always blocked">
      <QueryState query={query}>
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">These actions are refused whatever you approve, and no rule can allow them.</p>
        <ul>
          {(query.data?.blocklist ?? []).map((item) => (
            <li key={item.id} className="flex items-start gap-2 border-t-[0.5px] border-border px-3.5 py-[9px] text-callout">
              <Lock aria-hidden="true" className="icon-md mt-0.5 shrink-0 text-muted-foreground" />
              <span>{item.description}</span>
            </li>
          ))}
        </ul>
      </QueryState>
    </PaneCard>
  );
}

export function ApprovalsSection() {
  return (
    <div className="flex flex-col gap-3">
      <BehaviourCard />
      <RulesCard />
      <BlocklistCard />
    </div>
  );
}
