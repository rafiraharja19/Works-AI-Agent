import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plug } from "lucide-react";
import { InspectorCard } from "@/components/inspector/session-rail";
import { Button } from "@/components/ui/button";
import { mcpApi, type McpServer } from "@/lib/settings-api";

type State = { label: string; tone: string; signIn: boolean };

function stateOf(server: McpServer): State {
  if (server.runtime?.needs_sign_in || (server.auth === "oauth" && server.oauth && !server.oauth.signed_in)) return { label: "Needs sign-in", tone: "text-warning", signIn: true };
  if (server.runtime?.error) return { label: "Error", tone: "text-destructive-text", signIn: false };
  if (server.runtime?.connected) return { label: "Connected", tone: "text-success", signIn: false };
  return { label: "Not connected", tone: "text-muted-foreground", signIn: false };
}

/** Kartu Connectors: server MCP yang sudah disetujui beserta statusnya; server OAuth yang belum masuk punya tombol Sign in. */
export function ConnectorsCard() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["mcp-servers"], queryFn: mcpApi.list });
  const signIn = useMutation({
    mutationFn: (id: string) => mcpApi.startOAuth(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["mcp-servers"] }),
    onError: () => toast.error("Could not start sign-in."),
  });
  const servers = (query.data ?? []).filter((server) => server.status === "approved");
  if (servers.length === 0) return null;
  const needSignIn = servers.filter((server) => stateOf(server).signIn).length;
  const summary = needSignIn > 0 ? `${servers.length - needSignIn} active · ${needSignIn} sign-in` : `${servers.length} active`;
  return (
    <InspectorCard title="Connectors" icon={Plug} summary={summary}>
      <ul className="space-y-1.5">
        {servers.map((server) => {
          const state = stateOf(server);
          return (
            <li key={server.id} className="flex items-center gap-2 text-footnote">
              <span className="min-w-0 flex-1 truncate text-foreground">{server.id}</span>
              {state.signIn ? (
                <Button variant="secondary" size="sm" aria-label={`Sign in to ${server.id}`} onClick={() => signIn.mutate(server.id)} disabled={signIn.isPending}>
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
