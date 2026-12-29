import { useState } from "react";
import { BrandLogo } from "@/components/provider-logo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Inbox, Wrench } from "lucide-react";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, PaneSwitch, PANE_SELECT, paneInput, paneTextarea } from "@/components/settings/pane-form";
import { AgentInstructions } from "@/components/settings/agent-instructions";
import { confirmAction } from "@/lib/confirm";
import { PathPicker } from "@/components/ui/path-picker";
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
              <Button size={24} variant="secondary" disabled={!token} title={token ? undefined : "A token can be copied only right after it is created."} onClick={() => token && void navigator.clipboard?.writeText(token)}>
                Copy
              </Button>
              <Button
                size={24}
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
                  size={24}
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
            <Button size={24} variant="secondary" className="mt-2" onClick={() => setToken(null)}>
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
        <Button size={24} variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>
          Check again
        </Button>
      }
    >
      <PaneNote>Let Works run short Python programs to calculate or process data. The code runs in an isolated Docker container, and you see the full code on a card before every run.</PaneNote>
      <PaneQuery query={query}>
        <PaneSwitch
          label="Allow Works to run code"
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
    <PaneCard title="Import from another AI app">
      <PaneNote>Bring over what another AI app already knows about you: its profile, persona, memories, and skills. Nothing is applied until you approve each item.</PaneNote>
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
        <Row label="App">
          <Select
            aria-label="App"
            className={PANE_SELECT}
            value={agent}
            onValueChange={(value) => setAgent(value as ImportAgent)}
            options={(Object.keys(AGENT_LABEL) as ImportAgent[]).map((key) => ({ value: key, label: AGENT_LABEL[key] }))}
          />
        </Row>
        <FormRow label="Folder" description="Leave empty to use its usual folder." htmlFor="import-folder">
          <PathPicker id="import-folder" mode="folder" value={path} onChange={setPath} placeholder="Its folder on this computer" />
        </FormRow>
        <PaneBlock>
          <Button type="submit" size={24} variant="secondary" disabled={busy}>
            Scan
          </Button>
        </PaneBlock>
      </form>
      {last ? (
        <PaneBlock role="status" className="text-footnote text-muted-foreground">
          <p>{`Found ${last.queued.length} text item${last.queued.length === 1 ? "" : "s"} and ${last.skills.queued.length} skill${last.skills.queued.length === 1 ? "" : "s"} in ${last.root}.`}</p>
          {last.skills.queued.length > 0 ? <p>Review the skills in Skills &amp; tools, Catalog.</p> : null}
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
                <span className="inline-flex items-center gap-1.5 text-footnote text-muted-foreground">
                  <BrandLogo name={item.agent === "claude_code" ? "claude-code" : item.agent} size="sm" />
                  {`${AGENT_LABEL[item.agent]} · ${item.source_file}`}
                </span>
                <span className="flex-1" />
                <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => agentImportApi.approve(item.id), "Imported")) && (await refresh())}>
                  Approve
                </Button>
                <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => agentImportApi.reject(item.id), "Rejected")) && (await refresh())}>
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
    <div>
      <AgentInstructions />
      <McpServeCard />
      <CompressionPreviewCard />
      <BuildCard />
      <ExecuteCodeCard />
      <ImportCard />
    </div>
  );
}
