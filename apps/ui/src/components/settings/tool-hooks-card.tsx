import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { confirmAction } from "@/lib/confirm";
import { splitCommand, toolHooksApi, type HookTestResult, type ToolHook } from "@/lib/tool-hooks-api";
import { Select } from "@/components/ui/select";
import { SwitchRow } from "@/components/ui/switch";

const DECISION_TEXT: Record<HookTestResult["decision"], string> = { none: "No decision (the tool would run as usual)", block: "Would block the tool", ask: "Would ask you to approve the tool" };

function HookRow({ hook, onChange }: { hook: ToolHook; onChange: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [result, setResult] = useState<HookTestResult | null>(null);
  const command = hook.argv.join(" ");

  return (
    <li className="py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{hook.name}</span>
        <Badge>{hook.event === "pre_tool" ? "Before a tool" : "After a tool"}</Badge>
        <Badge tone={hook.enabled ? "good" : "warn"}>{hook.enabled ? "Approved" : "Not approved"}</Badge>
        <span className="text-footnote text-muted-foreground">tools: {hook.tools.join(", ")}</span>
      </div>
      <p className="mt-1 break-all font-mono text-footnote text-muted-foreground">{command}</p>
      {result ? (
        <p className="mt-1 text-body" role="status">
          {DECISION_TEXT[result.decision]}
          {result.reason ? `: ${result.reason}` : ""}
          {!result.ok && result.note ? ` (${result.note.replace(/_/g, " ")})` : ""}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {hook.enabled ? (
          <>
            <Button size="sm" variant="secondary" disabled={busy} onClick={async () => { try { setResult(await toolHooksApi.test(hook.id)); } catch { toast.error("Could not test the hook."); } }}>
              Test
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => toolHooksApi.disable(hook.id), "Hook turned off")) && (await onChange())}>
              Turn off
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              const ok = await confirmAction(`This program will run on your computer, with your permissions, before or after matching tools:\n\n${command}\n\nIf the script file changes later, the hook stops until you approve it again.`, {
                title: `Approve the hook ${hook.name}?`,
                confirmLabel: "Approve",
              });
              if (ok && (await run(() => toolHooksApi.approve(hook.id), "Hook approved"))) await onChange();
            }}
          >
            Approve…
          </Button>
        )}
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if ((await confirmAction("The script file itself is not deleted.", { title: `Delete the hook ${hook.name}?`, confirmLabel: "Delete", destructive: true })) && (await run(() => toolHooksApi.remove(hook.id), "Hook deleted"))) await onChange();
          }}
        >
          Delete
        </Button>
      </div>
    </li>
  );
}

/** Hooks pre/post tool (15.5-h): skrip lokal milik pemilik; mati bawaan; hanya bisa memperketat. */
export function ToolHooksCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["tool-hooks"], queryFn: toolHooksApi.get });
  const { busy, run } = useAction();
  const [name, setName] = useState("");
  const [event, setEvent] = useState<ToolHook["event"]>("pre_tool");
  const [tools, setTools] = useState("*");
  const [command, setCommand] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["tool-hooks"] });
  const argv = splitCommand(command);

  return (
    <Card
      title="Tool hooks"
      description="Run your own script before or after the agent uses a tool. A script can block a tool, make Works ask you first, or just log. It can never allow something that your approval rules, blocked actions, or approval cards would stop. Off by default; each script needs your approval."
    >
      <QueryState query={query}>
        <SwitchRow
          label="Run tool hooks"
          checked={query.data?.enabled ?? false}
          disabled={busy}
          onCheckedChange={async (enabled) => (await run(() => toolHooksApi.setEnabled(enabled), enabled ? "Tool hooks on" : "Tool hooks off")) && (await refresh())}
        />
        {query.data && query.data.hooks.length > 0 ? (
          <ul className="mt-3 divide-y divide-border">
            {query.data.hooks.map((hook) => (
              <HookRow key={hook.id} hook={hook} onChange={refresh} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-body text-muted-foreground">No hooks yet.</p>
        )}
        <form
          className="mt-4 grid gap-3 border-t border-border pt-4"
          onSubmit={async (submitEvent) => {
            submitEvent.preventDefault();
            const toolList = tools.split(",").map((item) => item.trim()).filter(Boolean);
            if (await run(() => toolHooksApi.create({ name: name.trim(), event, argv, tools: toolList.length ? toolList : ["*"] }), "Hook added. Approve it to turn it on.")) {
              setName("");
              setCommand("");
              await refresh();
            }
          }}
        >
          <Field label="Name">
            <input className={inputClass} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="When">
              <Select
                aria-label="When"
                value={event}
                onValueChange={(value) => setEvent(value as ToolHook["event"])}
                options={[
                  { value: "pre_tool", label: "Before a tool runs" },
                  { value: "post_tool", label: "After a tool ran (log only)" },
                ]}
              />
            </Field>
            <Field label="For tools" hint="Names or patterns, separated by commas, such as run_shell or mcp*. * means all.">
              <input className={inputClass} value={tools} onChange={(e) => setTools(e.target.value)} />
            </Field>
          </div>
          <Field label="Command" hint='The program and its arguments, for example: python "C:\Scripts\check.py". It is not run through a shell.'>
            <input className={`${inputClass} font-mono`} value={command} onChange={(e) => setCommand(e.target.value)} />
          </Field>
          <div>
            <Button type="submit" variant="secondary" disabled={busy || !name.trim() || argv.length === 0}>
              Add hook
            </Button>
          </div>
        </form>
      </QueryState>
    </Card>
  );
}
