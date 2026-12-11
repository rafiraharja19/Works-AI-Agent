import { Fragment, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CornerDownRight } from "lucide-react";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { confirmAction } from "@/lib/confirm";
import { splitCommand, toolHooksApi, type HookTestResult, type ToolHook } from "@/lib/tool-hooks-api";
import { Select } from "@/components/ui/select";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { Switch } from "@/components/ui/switch";
import { PaneBlock, PaneNote, PaneQuery, PaneSwitch, PANE_SELECT, paneInput } from "@/components/settings/pane-form";

const SEARCH_MIN_ROWS = 10; // aturan 13e: kolom cari hanya bila daftar > 10 baris

const DECISION_TEXT: Record<HookTestResult["decision"], string> = { none: "No decision (the tool would run as usual)", block: "Would block the tool", ask: "Would ask you to approve the tool" };

function HookRow({ hook, onChange }: { hook: ToolHook; onChange: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [result, setResult] = useState<HookTestResult | null>(null);
  const command = hook.argv.join(" ");

  const approve = async () => {
    const ok = await confirmAction(`This program will run on your computer, with your permissions, before or after matching tools:

${command}

If the script file changes later, the hook stops until you approve it again.`, {
      title: `Approve the hook ${hook.name}?`,
      confirmLabel: "Approve",
    });
    if (ok && (await run(() => toolHooksApi.approve(hook.id), "Hook approved"))) await onChange();
  };

  return (
    <Fragment>
      <Row label={hook.name} description={command} icon={<CornerDownRight aria-hidden="true" className="icon-md text-muted-foreground" />}>
        <Badge>{hook.event === "pre_tool" ? "Before a tool" : "After a tool"}</Badge>
        {hook.enabled ? (
          <Button size={24} variant="secondary" disabled={busy} onClick={async () => { try { setResult(await toolHooksApi.test(hook.id)); } catch { toast.error("Could not test the hook."); } }}>
            Test
          </Button>
        ) : null}
        <Button
          size={24}
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if ((await confirmAction("The script file itself is not deleted.", { title: `Delete the hook ${hook.name}?`, confirmLabel: "Delete", destructive: true })) && (await run(() => toolHooksApi.remove(hook.id), "Hook deleted"))) await onChange();
          }}
        >
          Delete
        </Button>
        <Switch
          aria-label={`Hook ${hook.name}`}
          checked={hook.enabled}
          disabled={busy}
          onCheckedChange={async (on) => (on ? await approve() : (await run(() => toolHooksApi.disable(hook.id), "Hook turned off")) && (await onChange()))}
        />
      </Row>
      <p className="px-3.5 pb-2 text-footnote text-muted-foreground">
        tools: {hook.tools.join(", ")} · {hook.enabled ? "Approved" : "Not approved: turn it on to review and approve"}
      </p>
      {result ? (
        <p className="px-3.5 pb-2 text-callout" role="status">
          {DECISION_TEXT[result.decision]}
          {result.reason ? `: ${result.reason}` : ""}
          {!result.ok && result.note ? ` (${result.note.replace(/_/g, " ")})` : ""}
        </p>
      ) : null}
    </Fragment>
  );
}

/** Hooks pre/post tool (15.5-h): skrip lokal milik pemilik; mati bawaan; hanya bisa memperketat. */
export function ToolHooksCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["tool-hooks"], queryFn: toolHooksApi.get });
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [event, setEvent] = useState<ToolHook["event"]>("pre_tool");
  const [tools, setTools] = useState("*");
  const [command, setCommand] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["tool-hooks"] });
  const argv = splitCommand(command);
  const [search, setSearch] = useState("");
  const [eventFilter, setEventFilter] = useState("all");
  const all = query.data?.hooks ?? [];
  const shown = all.filter((hook) => (eventFilter === "all" || hook.event === eventFilter) && `${hook.name} ${hook.argv.join(" ")} ${hook.tools.join(" ")}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <PaneCard
      title="Scripts around tools"
      actions={
        <Button size={24} variant="secondary" aria-expanded={adding} onClick={() => setAdding((open) => !open)}>
          Add hook
        </Button>
      }
    >
      <PaneQuery query={query}>
        <PaneSwitch
          label="Run tool hooks"
          description="Off by default; each script needs your approval"
          checked={query.data?.enabled ?? false}
          disabled={busy}
          onCheckedChange={async (enabled) => (await run(() => toolHooksApi.setEnabled(enabled), enabled ? "Scripts around tools on" : "Scripts around tools off")) && (await refresh())}
        />
        <PaneNote>Run your own script before or after a tool; it can only make Works stricter, never allow what your approval rules would stop.</PaneNote>
        {all.length > SEARCH_MIN_ROWS ? (
          <PaneBlock>
            <ListToolbar query={search} onQueryChange={setSearch} searchLabel="Search hooks" placeholder="Search hooks…"
              count={`${shown.length} of ${all.length}`}
              filter={{ label: "Event", groups: [{ label: "Event", value: eventFilter, all: "all", onChange: setEventFilter, options: [{ value: "all", label: "All" }, { value: "pre_tool", label: "Before a tool" }, { value: "post_tool", label: "After a tool" }] }] }}
            />
          </PaneBlock>
        ) : null}
        {all.length > 0 && shown.length === 0 ? (
          <PaneBlock>
            <p className="text-callout text-muted-foreground">No results</p>
          </PaneBlock>
        ) : all.length > 0 ? (
          shown.map((hook) => <HookRow key={hook.id} hook={hook} onChange={refresh} />)
        ) : (
          <PaneNote>No hooks yet.</PaneNote>
        )}
        {adding ? (
        <form
          className="border-t-[0.5px] border-border"
          onSubmit={async (submitEvent) => {
            submitEvent.preventDefault();
            const toolList = tools.split(",").map((item) => item.trim()).filter(Boolean);
            if (await run(() => toolHooksApi.create({ name: name.trim(), event, argv, tools: toolList.length ? toolList : ["*"] }), "Hook added. Approve it to turn it on.")) {
              setName("");
              setCommand("");
              setAdding(false);
              await refresh();
            }
          }}
        >
          <FormRow label="Name" htmlFor="hook-name">
            <input id="hook-name" className={paneInput} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </FormRow>
          <Row label="When">
              <Select
                aria-label="When"
                className={PANE_SELECT}
                selectorIcon
                value={event}
                onValueChange={(value) => setEvent(value as ToolHook["event"])}
                options={[
                  { value: "pre_tool", label: "Before a tool runs" },
                  { value: "post_tool", label: "After a tool ran (log only)" },
                ]}
              />
          </Row>
          <FormRow label="For tools" description="Names or patterns, separated by commas, such as run_shell or mcp*. * means all." htmlFor="hook-tools">
            <input id="hook-tools" className={paneInput} value={tools} onChange={(e) => setTools(e.target.value)} />
          </FormRow>
          <FormRow label="Command" description='The program and its arguments, for example: python "C:\Scripts\check.py". It is not run through a shell.' htmlFor="hook-command">
            <input id="hook-command" className={`${paneInput} font-mono`} value={command} onChange={(e) => setCommand(e.target.value)} />
          </FormRow>
          <div className="border-t-[0.5px] border-border px-3.5 py-2.5">
            <Button size={24} type="submit" variant="secondary" disabled={busy || !name.trim() || argv.length === 0}>
              Save hook
            </Button>
          </div>
        </form>
        ) : null}
      </PaneQuery>
    </PaneCard>
  );
}
