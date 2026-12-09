import { PlugZap } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/notify";
import { InspectorCard } from "@/components/inspector/session-rail";
import { Button } from "@/components/ui/button";
import { mcpApi, type McpServer } from "@/lib/settings-api";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/provider-logo";

type State = { label: string; tone: string; dot: string; signIn: boolean };

function stateOf(server: McpServer): State {
  if (server.runtime?.needs_sign_in || (server.auth === "oauth" && server.oauth && !server.oauth.signed_in)) return { label: "Needs sign-in", tone: "text-warning", dot: "bg-warning", signIn: true };
  if (server.runtime?.error) return { label: "Error", tone: "text-destructive-text", dot: "bg-destructive", signIn: false };
  if (server.runtime?.connected) return { label: "Connected", tone: "text-success", dot: "bg-success", signIn: false };
  return { label: "Not connected", tone: "text-muted-foreground", dot: "bg-muted-foreground", signIn: false };
}

/** Kartu Connectors: server MCP yang sudah disetujui beserta statusnya; server OAuth yang belum masuk punya tombol Sign in. */
export function ConnectorsCard() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["mcp-servers"], queryFn: mcpApi.list });
  const signIn = useMutation({
    mutationFn: (id: string) => mcpApi.startOAuth(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["mcp-servers"] }),
    onError: () => notify.error("Could not start sign-in."),
  });
  const servers = (query.data ?? []).filter((server) => server.status === "approved");
  if (servers.length === 0) return null;
  return (
    <InspectorCard title="Connectors" icon={PlugZap} summary={String(servers.length)}>
      <ul className="space-y-1.5">
        {servers.map((server) => {
          const state = stateOf(server);
          return (
            <li key={server.id} className="flex items-center gap-2 text-footnote">
              <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", state.dot)} />
              <BrandLogo name={server.id} />
              <span className="min-w-0 flex-1 truncate text-foreground">{server.id}</span>
              {state.signIn ? (
                <Button variant="secondary" size={24} aria-label={`Sign in to ${server.id}`} onClick={() => signIn.mutate(server.id)} disabled={signIn.isPending}>
                  Sign in
                </Button>
              ) : (
                <span className={state.tone}>{state.label}</span>
              )}
            </li>
          );
        })}
      </ul>
    </InspectorCard>
  );
}
