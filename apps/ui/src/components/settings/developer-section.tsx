import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Inbox, Wrench } from "lucide-react";
import { Badge, Card, Field, QueryState, inputClass, textareaClass, useAction } from "@/components/kit";
import { McpForm } from "@/components/settings/access-section";
import { confirmAction } from "@/lib/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { toolsApi } from "@/lib/tools-api";
import { agentImportApi, executeCodeApi, mcpServeApi, toolsCatalogApi, type ImportAgent, type ImportScan } from "@/lib/settings-api";
import { Select } from "@/components/ui/select";
import { SwitchRow } from "@/components/ui/switch";
import { SCard, SRow, useHealth } from "@/components/settings/diagnostics-section";
import { usageApi } from "@/lib/settings-api";
import { InlineCode } from "@/components/inline-code";

function McpServeCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["mcp-serve"], queryFn: mcpServeApi.get, refetchInterval: 15000 });
  const { busy, run } = useAction();
  const [token, setToken] = useState<string | null>(null); // hanya di memori halaman ini, tampil sekali
  const data = query.data;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["mcp-serve"] });

  return (
    <SCard title="Works as an MCP server">
      <QueryState query={query}>
        <div className="border-t-[0.5px] border-border px-3.5 py-[9px] text-callout">
          <SwitchRow
            label="Turn on the MCP server"
            description="Lets another app (Claude Code, Hermes, and others) search your Works memory and past conversations. Read-only, off by default, and it only listens on this computer."
            checked={data?.enabled ?? false}
            disabled={busy || (!data?.token_set && !data?.enabled)}
            onCheckedChange={async (enabled) => (await run(() => mcpServeApi.setEnabled(enabled), enabled ? "MCP server on" : "MCP server off")) && (await refresh())}
          />
        </div>
        <SRow sub={data?.error ? <span className="text-destructive-text">{data.error}</span> : undefined} trailing={data?.running ? <Badge tone="good">Running</Badge> : <Badge tone="neutral">Off</Badge>}>
          Status
        </SRow>
        <SRow sub={<span className="break-all font-mono">{data?.url}</span>}>Address</SRow>
        <SRow
          sub={<span className="font-mono">••••••••{data?.token_last4 ?? ""}</span>}
          trailing={
            <>
              {data?.token_set ? <Badge tone="good">Created</Badge> : <Badge tone="warn">Not created</Badge>}
              <Button size="sm" variant="secondary" disabled={!token} title={token ? undefined : "A token can be copied only right after it is created."} onClick={() => token && void navigator.clipboard?.writeText(token)}>
                Copy
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={async () => {
                  if (data?.token_set && !(await confirmAction("The current token stops working right away. Apps that use it need the new one.", { title: "Replace the token?", confirmLabel: "Replace", destructive: true }))) return;
                  await run(async () => {
                    const created = await mcpServeApi.createToken();
                    setToken(created.token);
                    return created;
                  }, "Token created");
                  await refresh();
                }}
              >
                {data?.token_set ? "Replace token" : "Create token"}
              </Button>
              {data?.token_set ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if (await confirmAction("The MCP server turns off and apps that use the token lose access.", { title: "Delete the token?", confirmLabel: "Delete", destructive: true })) {
                      setToken(null);
                      if (await run(() => mcpServeApi.deleteToken(), "Token deleted")) await refresh();
                    }
                  }}
                >
                  Delete token
                </Button>
              ) : null}
            </>
          }
        >
          Token
        </SRow>
        {token ? (
          <div role="status" className="m-3.5 mt-0 rounded-xl border border-border bg-surface p-3 text-body">
            <p className="mb-1 font-semibold">Copy this token now. It is shown only once.</p>
            <InlineCode className="block break-all font-mono text-footnote">{token}</InlineCode>
            <p className="mt-2 text-footnote text-muted-foreground">
              In the other app, add an MCP server of type &quot;HTTP&quot; with the address above and the header <InlineCode className="font-mono">Authorization: Bearer &lt;token&gt;</InlineCode>.
            </p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => setToken(null)}>
              I have copied it
            </Button>
          </div>
        ) : null}
      </QueryState>
    </SCard>
  );
}

function ExecuteCodeCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["execute-code"], queryFn: executeCodeApi.get, refetchOnWindowFocus: false }); // memeriksa Docker: jangan terlalu sering
  const { busy, run } = useAction();
  const data = query.data;

  return (
    <Card
      title="Run code"
      description="Let the assistant run short Python programs to calculate or process data. The code runs in an isolated Docker container, and you see the full code on a card before every run."
      actions={
        <Button size="sm" variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>
          Check again
        </Button>
      }
    >
      <QueryState query={query}>
        <SwitchRow
          label="Allow the assistant to run code"
          checked={data?.enabled ?? false}
          disabled={busy}
          onCheckedChange={async (enabled) => (await run(() => executeCodeApi.setEnabled(enabled), enabled ? "Run code on" : "Run code off")) && (await queryClient.invalidateQueries({ queryKey: ["execute-code"] }))}
        />
        <p className="mb-4 text-footnote text-muted-foreground">Off by default. Every run asks for your approval, and that approval is never remembered.</p>
        <dl className="grid gap-x-4 gap-y-2 border-t border-border pt-4 text-body sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">Docker</dt>
          <dd className="flex flex-wrap items-center gap-2">
            {data?.docker_ready ? <Badge tone="good">Running</Badge> : <Badge tone="warn">Not running</Badge>}
            {!data?.docker_ready ? <span className="text-muted-foreground">Start Docker Desktop. The tool is only offered while Docker answers.</span> : null}
          </dd>
          <dt className="text-muted-foreground">Limits</dt>
          <dd className="text-muted-foreground">{data ? `No network · ${data.memory} memory · ${data.timeout_seconds} seconds per run · image ${data.image}` : ""}</dd>
          <dt className="text-muted-foreground">Your files</dt>
          <dd className="text-muted-foreground">{data ? `Not mounted. The code can only read files in folders you allowed, through ${data.rpc_tools.join(", ")}.` : ""}</dd>
        </dl>
      </QueryState>
    </Card>
  );
}

const AGENT_LABEL: Record<ImportAgent, string> = { openclaw: "OpenClaw", hermes: "Hermes", claude_code: "Claude Code" };
const KIND_LABEL = { about_me: "About me", persona: "Persona", memory: "Memory" } as const;

function ImportCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["agent-import"], queryFn: agentImportApi.list });
  const { busy, run } = useAction();
  const [agent, setAgent] = useState<ImportAgent>("hermes");
  const [path, setPath] = useState("");
  const [last, setLast] = useState<ImportScan | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["agent-import"] });

  return (
    <Card
      title="Import from another agent"
      description="Bring over what another assistant already knows about you: its profile, persona, memories, and skills. Nothing is applied until you approve each item."
    >
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void (async () => {
            const done = await run(async () => {
              const result = await agentImportApi.scan(agent, path);
              setLast(result);
              return result;
            }, "Scan finished");
            if (done) await refresh();
          })();
        }}
      >
        <Field label="Assistant" className="w-44">
          <Select
            aria-label="Assistant"
            value={agent}
            onValueChange={(value) => setAgent(value as ImportAgent)}
            options={(Object.keys(AGENT_LABEL) as ImportAgent[]).map((key) => ({ value: key, label: AGENT_LABEL[key] }))}
          />
        </Field>
        <Field label="Folder" hint="Leave empty to use its usual folder." className="min-w-56 flex-1">
          <input className={inputClass} value={path} onChange={(event) => setPath(event.target.value)} placeholder="Its folder on this computer" spellCheck={false} autoComplete="off" />
        </Field>
        <Button type="submit" size="sm" variant="secondary" disabled={busy}>
          Scan
        </Button>
      </form>
      {last ? (
        <div role="status" className="mt-3 text-body text-muted-foreground">
          <p>{`Found ${last.queued.length} text item${last.queued.length === 1 ? "" : "s"} and ${last.skills.queued.length} skill${last.skills.queued.length === 1 ? "" : "s"} in ${last.root}.`}</p>
          {last.skills.queued.length > 0 ? <p>Review the skills in Knowledge, Catalog.</p> : null}
          {last.skipped.length > 0 ? (
            <ul className="mt-1 list-disc pl-5">
              {last.skipped.slice(0, 5).map((entry, index) => (
                <li key={`${entry.file}-${index}`}>{`${entry.file}: skipped, ${entry.reason}`}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <div className="mt-4 border-t border-border pt-4">
        <QueryState query={query}>
          {query.data && query.data.length > 0 ? (
            <ul className="divide-y divide-border">
              {query.data.map((item) => (
                <li key={item.id} className="py-3 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral">{KIND_LABEL[item.kind]}</Badge>
                    <span className="text-footnote text-muted-foreground">{`${AGENT_LABEL[item.agent]} · ${item.source_file}`}</span>
                    <span className="flex-1" />
                    <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => agentImportApi.approve(item.id), "Imported")) && (await refresh())}>
                      Approve
                    </Button>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => agentImportApi.reject(item.id), "Rejected")) && (await refresh())}>
                      Reject
                    </Button>
                  </div>
                  <p className="mt-1 line-clamp-4 whitespace-pre-wrap break-words text-body">{item.content}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Inbox}>Nothing is waiting for review.</EmptyState>
          )}
        </QueryState>
      </div>
    </Card>
  );
}

const SOURCE_LABEL = { builtin: "Built-in", mcp: "MCP server", authored: "Created" } as const;
const TIER_TONE = { read: "good", write: "warn", exec: "bad" } as const;
const STATUS_LABEL: Record<string, string> = { available: "Available", active: "Active", waiting: "Waiting for approval", inactive: "Inactive" };

function splitList(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function CreateToolForm({ onDone }: { onDone: () => void }) {
  const { busy, run } = useAction();
  const [form, setForm] = useState({ name: "", description: "", functions: "", code: "", tests: "", network: "", env: "" });
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  return (
    <form
      className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        void (async () => {
          const done = await run(
            () =>
              toolsCatalogApi.submit({
                name: form.name.trim(),
                description: form.description.trim(),
                functions: splitList(form.functions),
                code: form.code,
                tests: form.tests,
                ...(splitList(form.network).length ? { network: splitList(form.network) } : {}),
                ...(splitList(form.env).length ? { env: splitList(form.env) } : {}),
              }),
            "Submitted. It is checked and tested first, then waits for your approval in Knowledge, Tools.",
          );
          if (done) onDone();
        })();
      }}
    >
      <Field label="Name" hint="Lowercase letters, digits, and -.">
        <input className={inputClass} value={form.name} onChange={(event) => set("name", event.target.value.toLowerCase())} required pattern="[a-z0-9][a-z0-9-]{0,63}" spellCheck={false} />
      </Field>
      <Field label="Functions" hint="Names from the code below that become tools, separated by commas.">
        <input className={inputClass} value={form.functions} onChange={(event) => set("functions", event.target.value)} required placeholder="add, multiply" spellCheck={false} />
      </Field>
      <Field className="sm:col-span-2" label="What it does" hint="One or two sentences. This is what the reviewer checks the code against.">
        <input className={inputClass} value={form.description} onChange={(event) => set("description", event.target.value)} required maxLength={500} />
      </Field>
      <Field className="sm:col-span-2" label="Code (server.py)" hint="Python standard library only. Functions take and return JSON values.">
        <textarea className={textareaClass} value={form.code} onChange={(event) => set("code", event.target.value)} required spellCheck={false} />
      </Field>
      <Field className="sm:col-span-2" label="Tests (tests/test_tool.py)" hint="A unittest file that checks the functions. Required.">
        <textarea className={textareaClass} value={form.tests} onChange={(event) => set("tests", event.target.value)} required spellCheck={false} />
      </Field>
      <Field label="Allowed websites" hint="Optional. Leave empty for no network access.">
        <input className={inputClass} value={form.network} onChange={(event) => set("network", event.target.value)} placeholder="api.example.com" spellCheck={false} />
      </Field>
      <Field label="Environment names" hint="Optional. Names it reads, never values.">
        <input className={inputClass} value={form.env} onChange={(event) => set("env", event.target.value)} placeholder="EXAMPLE_TOKEN" spellCheck={false} />
      </Field>
      <div className="flex items-end justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="secondary" disabled={busy}>
          Submit for review
        </Button>
      </div>
    </form>
  );
}

function ToolsCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["tools-catalog"], queryFn: toolsCatalogApi.list, refetchInterval: 20000 });
  const { busy, run } = useAction();
  const [filter, setFilter] = useState<"all" | "builtin" | "mcp" | "authored">("all");
  const [adding, setAdding] = useState<"none" | "mcp" | "tool">("none");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["tools-catalog"] });
  const items = (query.data?.items ?? []).filter((item) => filter === "all" || item.source === filter);

  return (
    <Card
      title="Tools"
      description="Everything the assistant can use: built-in tools, tools from MCP servers, and tools created by you or by the assistant. Tools that write, run, or send always ask first."
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setAdding(adding === "mcp" ? "none" : "mcp")} aria-expanded={adding === "mcp"}>
            Add MCP server
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setAdding(adding === "tool" ? "none" : "tool")} aria-expanded={adding === "tool"}>
            Create tool
          </Button>
        </div>
      }
    >
      {adding === "mcp" ? <McpForm onDone={() => { setAdding("none"); void refresh(); }} /> : null}
      {adding === "tool" ? <CreateToolForm onDone={() => { setAdding("none"); void refresh(); }} /> : null}
      <QueryState query={query}>
        <div className="mb-2 mt-1 flex flex-wrap items-center gap-2 text-body">
          <div className="flex items-center gap-2 text-muted-foreground">
            Show
            <Select
              aria-label="Show"
              className="w-40"
              value={filter}
              onValueChange={(value) => setFilter(value as typeof filter)}
              options={[
                { value: "all", label: "All tools" },
                { value: "builtin", label: "Built-in" },
                { value: "mcp", label: "MCP servers" },
                { value: "authored", label: "Created" },
              ]}
            />
          </div>
          <span className="text-footnote text-muted-foreground">{`${query.data?.counts.builtin ?? 0} built-in · ${query.data?.counts.mcp ?? 0} from MCP servers · ${query.data?.counts.authored ?? 0} created`}</span>
        </div>
        {items.length > 0 ? (
          <ul className="divide-y divide-border">
            {items.map((item) => (
              <li key={`${item.source}-${item.name}`} className="flex flex-wrap items-center gap-2 py-2 text-body">
                <span className="min-w-0 flex-1 basis-48 break-all font-mono">{item.name}</span>
                <Badge tone="neutral">{SOURCE_LABEL[item.source]}</Badge>
                {item.tier ? <Badge tone={TIER_TONE[item.tier as keyof typeof TIER_TONE] ?? "neutral"}>{item.approval ? `${item.tier} · asks first` : item.tier}</Badge> : null}
                <Badge tone={item.status === "active" || item.status === "available" ? "good" : item.status === "waiting" ? "warn" : "neutral"}>{STATUS_LABEL[item.status] ?? item.status}</Badge>
                {item.source === "authored" && item.status === "active" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    aria-label={`Withdraw ${item.name}`}
                    onClick={async () => {
                      if (await confirmAction(`The tool "${item.name}" stops being available. An earlier version, if there is one, becomes active again.`, { title: "Withdraw this tool?", confirmLabel: "Withdraw", destructive: true })) {
                        if (await run(() => toolsApi.withdraw(item.name), "Tool withdrawn")) await refresh();
                      }
                    }}
                  >
                    Withdraw
                  </Button>
                ) : null}
                {item.description || item.detail ? <p className="basis-full text-footnote text-muted-foreground">{[item.description, item.detail].filter(Boolean).join(" · ")}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Wrench}>No tools match this filter.</EmptyState>
        )}
      </QueryState>
    </Card>
  );
}

/** Kartu mockup "Tool result compression · preview": angka dari pengukuran 7 hari (mode bayangan: belum diterapkan). */
function CompressionPreviewCard() {
  const query = useQuery({ queryKey: ["usage", "7"], queryFn: () => usageApi.get(7) });
  const c = query.data?.compression;
  const pct = c ? Math.round(c.totals.saved_pct_of_input) : 0;
  const text = !c || c.mode === "off" ? "Measuring is off. Turn it on in Usage & budget." : c.verdict === "not_enough_data" ? "Not enough data yet." : `${c.mode === "on" ? "Saved" : "Would save"} ${pct}% of input tokens this week`;
  return (
    <SCard title="Tool result compression" small="· preview">
      <SRow>{query.isPending ? "Checking…" : text}</SRow>
    </SCard>
  );
}

function BuildCard() {
  const health = useHealth();
  const commit = health.data?.build?.commit?.slice(0, 7);
  const version = window.works?.desktop?.version;
  const text = [commit ? `commit ${commit}` : null, version ? `v${version}` : null].filter(Boolean).join(" · ") || "No build details";
  return (
    <SCard title="Build">
      <SRow>
        <span className="font-mono text-footnote text-muted-foreground">{text}</span>
      </SRow>
    </SCard>
  );
}

export function DeveloperSection() {
  return (
    <div className="space-y-4">
      <McpServeCard />
      <CompressionPreviewCard />
      <BuildCard />
      <ToolsCard />
      <ExecuteCodeCard />
      <ImportCard />
    </div>
  );
}
