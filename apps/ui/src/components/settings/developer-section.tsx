import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Inbox, Wrench } from "lucide-react";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, PaneSwitch, PANE_SELECT, paneInput, paneTextarea } from "@/components/settings/pane-form";
import { McpForm } from "@/components/settings/access-section";
import { confirmAction } from "@/lib/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { toolsApi } from "@/lib/tools-api";
import { agentImportApi, executeCodeApi, mcpServeApi, toolsCatalogApi, type ImportAgent, type ImportScan } from "@/lib/settings-api";
import { Select } from "@/components/ui/select";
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
      <PaneQuery query={query}>
        <PaneSwitch
          label="Turn on the MCP server"
          description="Lets another app (Claude Code, Hermes, and others) search your Works memory and past conversations. Read-only, off by default, and it only listens on this computer."
          checked={data?.enabled ?? false}
          disabled={busy || (!data?.token_set && !data?.enabled)}
          onCheckedChange={async (enabled) => (await run(() => mcpServeApi.setEnabled(enabled), enabled ? "MCP server on" : "MCP server off")) && (await refresh())}
        />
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
          <PaneBlock role="status" className="text-callout">
          <div>
            <p className="mb-1 font-medium">Copy this token now. It is shown only once.</p>
            <InlineCode className="block break-all font-mono text-footnote">{token}</InlineCode>
            <p className="mt-2 text-footnote text-muted-foreground">
              In the other app, add an MCP server of type &quot;HTTP&quot; with the address above and the header <InlineCode className="font-mono">Authorization: Bearer &lt;token&gt;</InlineCode>.
            </p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => setToken(null)}>
              I have copied it
            </Button>
          </div>
          </PaneBlock>
        ) : null}
      </PaneQuery>
    </SCard>
  );
}

function ExecuteCodeCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["execute-code"], queryFn: executeCodeApi.get, refetchOnWindowFocus: false }); // memeriksa Docker: jangan terlalu sering
  const { busy, run } = useAction();
  const data = query.data;

  return (
    <PaneCard
      title="Run code"
      actions={
        <Button size="sm" variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>
          Check again
        </Button>
      }
    >
      <PaneNote>Let the assistant run short Python programs to calculate or process data. The code runs in an isolated Docker container, and you see the full code on a card before every run.</PaneNote>
      <PaneQuery query={query}>
        <PaneSwitch
          label="Allow the assistant to run code"
          description="Off by default. Every run asks for your approval, and that approval is never remembered."
          checked={data?.enabled ?? false}
          disabled={busy}
          onCheckedChange={async (enabled) => (await run(() => executeCodeApi.setEnabled(enabled), enabled ? "Run code on" : "Run code off")) && (await queryClient.invalidateQueries({ queryKey: ["execute-code"] }))}
        />
        <Row label="Docker" description={!data?.docker_ready ? "Start Docker Desktop. The tool is only offered while Docker answers." : undefined}>
          {data?.docker_ready ? <Badge tone="good">Running</Badge> : <Badge tone="warn">Not running</Badge>}
        </Row>
        <Row label="Limits" description={data ? `No network · ${data.memory} memory · ${data.timeout_seconds} seconds per run · image ${data.image}` : undefined} />
        <Row label="Your files" description={data ? `Not mounted. The code can only read files in folders you allowed, through ${data.rpc_tools.join(", ")}.` : undefined} />
      </PaneQuery>
    </PaneCard>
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
    <PaneCard title="Import from another agent">
      <PaneNote>Bring over what another assistant already knows about you: its profile, persona, memories, and skills. Nothing is applied until you approve each item.</PaneNote>
      <form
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
        <Row label="Assistant">
          <Select
            aria-label="Assistant"
            className={PANE_SELECT}
            selectorIcon
            value={agent}
            onValueChange={(value) => setAgent(value as ImportAgent)}
            options={(Object.keys(AGENT_LABEL) as ImportAgent[]).map((key) => ({ value: key, label: AGENT_LABEL[key] }))}
          />
        </Row>
        <FormRow label="Folder" description="Leave empty to use its usual folder." htmlFor="import-folder">
          <input id="import-folder" className={paneInput} value={path} onChange={(event) => setPath(event.target.value)} placeholder="Its folder on this computer" spellCheck={false} autoComplete="off" />
        </FormRow>
        <PaneBlock>
          <Button type="submit" size="sm" variant="secondary" disabled={busy}>
            Scan
          </Button>
        </PaneBlock>
      </form>
      {last ? (
        <PaneBlock role="status" className="text-footnote text-muted-foreground">
          <p>{`Found ${last.queued.length} text item${last.queued.length === 1 ? "" : "s"} and ${last.skills.queued.length} skill${last.skills.queued.length === 1 ? "" : "s"} in ${last.root}.`}</p>
          {last.skills.queued.length > 0 ? <p>Review the skills in Knowledge, Catalog.</p> : null}
          {last.skipped.length > 0 ? (
            <ul className="mt-1 list-disc pl-5">
              {last.skipped.slice(0, 5).map((entry, index) => (
                <li key={`${entry.file}-${index}`}>{`${entry.file}: skipped, ${entry.reason}`}</li>
              ))}
            </ul>
          ) : null}
        </PaneBlock>
      ) : null}
      <PaneQuery query={query}>
        {query.data && query.data.length > 0 ? (
          query.data.map((item) => (
            <PaneBlock key={item.id}>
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
              <p className="mt-1 line-clamp-4 whitespace-pre-wrap break-words text-callout">{item.content}</p>
            </PaneBlock>
          ))
        ) : (
          <PaneBlock>
            <EmptyState icon={Inbox}>Nothing is waiting for review.</EmptyState>
          </PaneBlock>
        )}
      </PaneQuery>
    </PaneCard>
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
      className="border-t-[0.5px] border-border"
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
      <FormRow label="Name" description="Lowercase letters, digits, and -." htmlFor="tool-name">
        <input id="tool-name" className={paneInput} value={form.name} onChange={(event) => set("name", event.target.value.toLowerCase())} required pattern="[a-z0-9][a-z0-9-]{0,63}" spellCheck={false} />
      </FormRow>
      <FormRow label="Functions" description="Names from the code below that become tools, separated by commas." htmlFor="tool-functions">
        <input id="tool-functions" className={paneInput} value={form.functions} onChange={(event) => set("functions", event.target.value)} required placeholder="add, multiply" spellCheck={false} />
      </FormRow>
      <FormRow label="What it does" description="One or two sentences. This is what the reviewer checks the code against." htmlFor="tool-description">
        <input id="tool-description" className={paneInput} value={form.description} onChange={(event) => set("description", event.target.value)} required maxLength={500} />
      </FormRow>
      <FormRow label="Code (server.py)" description="Python standard library only. Functions take and return JSON values." htmlFor="tool-code">
        <textarea id="tool-code" className={paneTextarea} value={form.code} onChange={(event) => set("code", event.target.value)} required spellCheck={false} />
      </FormRow>
      <FormRow label="Tests (tests/test_tool.py)" description="A unittest file that checks the functions. Required." htmlFor="tool-tests">
        <textarea id="tool-tests" className={paneTextarea} value={form.tests} onChange={(event) => set("tests", event.target.value)} required spellCheck={false} />
      </FormRow>
      <FormRow label="Allowed websites" description="Optional. Leave empty for no network access." htmlFor="tool-network">
        <input id="tool-network" className={paneInput} value={form.network} onChange={(event) => set("network", event.target.value)} placeholder="api.example.com" spellCheck={false} />
      </FormRow>
      <FormRow label="Environment names" description="Optional. Names it reads, never values." htmlFor="tool-env">
        <input id="tool-env" className={paneInput} value={form.env} onChange={(event) => set("env", event.target.value)} placeholder="EXAMPLE_TOKEN" spellCheck={false} />
      </FormRow>
      <PaneBlock className="flex items-end justify-end gap-2">
        <Button size="sm" type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" type="submit" variant="secondary" disabled={busy}>
          Submit for review
        </Button>
      </PaneBlock>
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
    <PaneCard
      title="Tools"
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
      <PaneNote>Everything the assistant can use: built-in tools, tools from MCP servers, and tools created by you or by the assistant. Tools that write, run, or send always ask first.</PaneNote>
      {adding === "mcp" ? <PaneBlock><McpForm onDone={() => { setAdding("none"); void refresh(); }} /></PaneBlock> : null}
      {adding === "tool" ? <CreateToolForm onDone={() => { setAdding("none"); void refresh(); }} /> : null}
      <PaneQuery query={query}>
        <Row label="Show" description={`${query.data?.counts.builtin ?? 0} built-in · ${query.data?.counts.mcp ?? 0} from MCP servers · ${query.data?.counts.authored ?? 0} created`}>
          <Select
            aria-label="Show"
            className={PANE_SELECT}
            selectorIcon
            value={filter}
            onValueChange={(value) => setFilter(value as typeof filter)}
            options={[
              { value: "all", label: "All tools" },
              { value: "builtin", label: "Built-in" },
              { value: "mcp", label: "MCP servers" },
              { value: "authored", label: "Created" },
            ]}
          />
        </Row>
        {items.length > 0 ? (
          items.map((item) => (
            <Row
              key={`${item.source}-${item.name}`}
              label={<span className="break-all font-mono">{item.name}</span>}
              description={[item.description, item.detail].filter(Boolean).join(" · ") || undefined}
            >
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
            </Row>
          ))
        ) : (
          <PaneBlock>
            <EmptyState icon={Wrench}>No tools match this filter.</EmptyState>
          </PaneBlock>
        )}
      </PaneQuery>
    </PaneCard>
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
