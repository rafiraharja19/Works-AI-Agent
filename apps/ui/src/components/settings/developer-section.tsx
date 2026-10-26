import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Card, Checkbox, QueryState, useAction } from "@/components/kit";
import { confirmAction } from "@/lib/confirm";
import { executeCodeApi, mcpServeApi } from "@/lib/settings-api";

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

export function DeveloperSection() {
  return (
    <div className="space-y-4">
      <McpServeCard />
      <ExecuteCodeCard />
    </div>
  );
}
