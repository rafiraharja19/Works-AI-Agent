import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Inbox } from "lucide-react";
import { Badge, Card, Checkbox, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { confirmAction } from "@/lib/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { agentImportApi, executeCodeApi, mcpServeApi, type ImportAgent, type ImportScan } from "@/lib/settings-api";

function McpServeCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["mcp-serve"], queryFn: mcpServeApi.get, refetchInterval: 15000 });
  const { busy, run } = useAction();
  const [token, setToken] = useState<string | null>(null); // hanya di memori halaman ini, tampil sekali
  const data = query.data;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["mcp-serve"] });

  return (
    <Card
      title="Works as an MCP server"
      description="Let another app (Claude Code, Hermes, and others) search your Works memory and past conversations. It is read-only: no writing, files, shell, or keys."
    >
      <QueryState query={query}>
        <Checkbox
          label="Turn on the MCP server"
          checked={data?.enabled ?? false}
          disabled={busy || (!data?.token_set && !data?.enabled)}
          onChange={async (enabled) => (await run(() => mcpServeApi.setEnabled(enabled), enabled ? "MCP server on" : "MCP server off")) && (await refresh())}
        />
        <p className="mb-4 text-xs text-muted-foreground">Off by default. It only listens on this computer, and every request needs the access token below.</p>
        <dl className="grid gap-x-4 gap-y-2 border-t border-border pt-4 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">Status</dt>
          <dd className="flex flex-wrap items-center gap-2">
            {data?.running ? <Badge tone="good">Running</Badge> : <Badge tone="neutral">Off</Badge>}
            {data?.error ? <span className="text-destructive-text">{data.error}</span> : null}
          </dd>
          <dt className="text-muted-foreground">Address</dt>
          <dd className="break-all font-mono">{data?.url}</dd>
          <dt className="text-muted-foreground">Access token</dt>
          <dd className="flex flex-wrap items-center gap-2">
            {data?.token_set ? <Badge tone="good">Created</Badge> : <Badge tone="warn">Not created</Badge>}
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
          </dd>
        </dl>
        {token ? (
          <div role="status" className="mt-4 rounded-card border border-border bg-surface p-3 text-sm">
            <p className="mb-1 font-medium">Copy this token now. It is shown only once.</p>
            <code className="block break-all font-mono text-xs">{token}</code>
            <p className="mt-2 text-xs text-muted-foreground">
              In the other app, add an MCP server of type &quot;HTTP&quot; with the address above and the header <code className="font-mono">Authorization: Bearer &lt;token&gt;</code>.
            </p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => setToken(null)}>
              I have copied it
            </Button>
          </div>
        ) : null}
      </QueryState>
    </Card>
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
        <Checkbox
          label="Allow the assistant to run code"
          checked={data?.enabled ?? false}
          disabled={busy}
          onChange={async (enabled) => (await run(() => executeCodeApi.setEnabled(enabled), enabled ? "Run code on" : "Run code off")) && (await queryClient.invalidateQueries({ queryKey: ["execute-code"] }))}
        />
        <p className="mb-4 text-xs text-muted-foreground">Off by default. Every run asks for your approval, and that approval is never remembered.</p>
        <dl className="grid gap-x-4 gap-y-2 border-t border-border pt-4 text-sm sm:grid-cols-[10rem_1fr]">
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
          <select className={inputClass} value={agent} onChange={(event) => setAgent(event.target.value as ImportAgent)}>
            {(Object.keys(AGENT_LABEL) as ImportAgent[]).map((key) => (
              <option key={key} value={key}>
                {AGENT_LABEL[key]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Folder" hint="Leave empty to use its usual folder." className="min-w-56 flex-1">
          <input className={inputClass} value={path} onChange={(event) => setPath(event.target.value)} placeholder="Its folder on this computer" spellCheck={false} autoComplete="off" />
        </Field>
        <Button type="submit" size="sm" variant="secondary" disabled={busy}>
          Scan
        </Button>
      </form>
      {last ? (
        <div role="status" className="mt-3 text-sm text-muted-foreground">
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
                    <span className="text-xs text-muted-foreground">{`${AGENT_LABEL[item.agent]} · ${item.source_file}`}</span>
                    <span className="flex-1" />
                    <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => agentImportApi.approve(item.id), "Imported")) && (await refresh())}>
                      Approve
                    </Button>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => agentImportApi.reject(item.id), "Rejected")) && (await refresh())}>
                      Reject
                    </Button>
                  </div>
                  <p className="mt-1 line-clamp-4 whitespace-pre-wrap break-words text-sm">{item.content}</p>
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

export function DeveloperSection() {
  return (
    <div className="space-y-4">
      <McpServeCard />
      <ExecuteCodeCard />
      <ImportCard />
    </div>
  );
}
