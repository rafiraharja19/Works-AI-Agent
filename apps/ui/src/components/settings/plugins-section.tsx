import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, PANE_SELECT, paneInput } from "@/components/settings/pane-form";
import { CircleCheck, Puzzle } from "lucide-react";
import { PathPicker } from "@/components/ui/path-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { apiJson } from "@/lib/api";
import { pluginsApi } from "@/lib/plugins-api";
import { confirmAction } from "@/lib/confirm";
import { Select } from "@/components/ui/select";
import { InlineCode } from "@/components/inline-code";

type McpComponent = { id: string; transport: "stdio" | "http"; command?: string; args?: string[]; url?: string; env_refs?: Record<string, string> };
type SkillComponent = { name: string; description: string; requested_tools?: string[]; install_as?: string | null };
type CommandComponent = { name: string; description: string; argument_hint?: string };
type HookComponent = { name: string; event: "pre_tool" | "post_tool"; tools: string[]; argv: string[] };
type Components = { skills?: SkillComponent[]; mcp_servers?: McpComponent[]; commands?: CommandComponent[]; hooks?: HookComponent[]; ignored?: string[]; warnings?: string[] };
type PluginRow = { name: string; version: string; description: string; license: string | null; origin: string | null; components: Components; kind?: "new" | "update" };
type PluginList = { installed: PluginRow[]; proposals: PluginRow[] };

function commandLine(server: McpComponent): string {
  return server.transport === "stdio" ? [server.command, ...(server.args ?? [])].join(" ") : (server.url ?? "");
}

function Components({ components }: { components: Components }) {
  const skills = components.skills ?? [];
  const servers = components.mcp_servers ?? [];
  const commands = components.commands ?? [];
  const hooks = components.hooks ?? [];
  return (
    <div className="mt-2 space-y-3 text-callout">
      {skills.length ? (
        <div>
          <p className="font-medium">Skills ({skills.length})</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
            {skills.map((skill) => (
              <li key={skill.name}>
                <span className="font-mono text-foreground">{skill.name}</span>
                {skill.install_as ? <> (installs as <span className="font-mono text-foreground">{skill.install_as}</span>, because that name is already taken)</> : null}: {skill.description}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {servers.length ? (
        <div>
          <p className="font-medium">MCP servers ({servers.length}) — these programs will run on your computer</p>
          <ul className="mt-1 space-y-1.5">
            {servers.map((server) => (
              <li key={server.id} className="border-t-[0.5px] border-border pt-1.5">
                <span className="font-mono text-footnote font-semibold">{server.id}</span> <Badge>{server.transport}</Badge>
                <InlineCode className="mt-1 block break-all text-footnote">{commandLine(server)}</InlineCode>
                {server.env_refs && Object.keys(server.env_refs).length ? <p className="mt-1 text-footnote text-muted-foreground">Reads from your environment: {Object.values(server.env_refs).join(", ")}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {commands.length ? (
        <div>
          <p className="font-medium">Slash commands ({commands.length})</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
            {commands.map((command) => (
              <li key={command.name}>
                <span className="font-mono text-foreground">{`/${command.name}`}</span>
                {command.description ? `: ${command.description}` : ""}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-footnote text-muted-foreground">Typing one sends its prompt as your message. Nothing runs.</p>
        </div>
      ) : null}
      {hooks.length ? (
        <div>
          <p className="font-medium">Hooks ({hooks.length}) — added switched off; you approve each one in Approvals &amp; safety</p>
          <ul className="mt-1 space-y-1.5">
            {hooks.map((hook, index) => (
              <li key={`${hook.name}-${index}`} className="border-t-[0.5px] border-border pt-1.5">
                <span className="text-footnote font-semibold">{hook.event === "pre_tool" ? "Before" : "After"}</span> <span className="font-mono text-footnote">{hook.tools.join(", ")}</span>
                <InlineCode className="mt-1 block break-all text-footnote">{hook.argv.join(" ")}</InlineCode>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {components.ignored?.length ? <p className="text-footnote text-muted-foreground">Not imported (never run): {components.ignored.join(", ")}</p> : null}
      {components.warnings?.length ? (
        <ul className="list-disc space-y-0.5 pl-5 text-footnote text-warning">
          {components.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function usePlugins() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["plugins"], queryFn: () => apiJson<PluginList>("/api/plugins") });
  const { busy, run } = useAction();
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["plugins"] }), queryClient.invalidateQueries({ queryKey: ["skills"] }), queryClient.invalidateQueries({ queryKey: ["mcp-servers"] })]);
  return { query, busy, run, refresh };
}

/** Tab Waiting: form "Add a plugin" dan antrean persetujuan plugin. */
export function PluginsWaiting() {
  const { query, busy, run, refresh } = usePlugins();
  const [source, setSource] = useState<"folder" | "zip" | "git">("folder");
  const [location, setLocation] = useState("");

  return (
    <div className="flex flex-col gap-3">
      <PaneCard title="Add a plugin">
        <PaneNote>A plugin bundles skills and MCP servers. Nothing is activated until you approve it below.</PaneNote>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run(() => apiJson("/api/plugins/install", { method: "POST", json: { source, location: location.trim() } }), "Plugin is waiting for your approval")) {
              setLocation("");
              await refresh();
            }
          }}
        >
          <Row label="Source">
            <Select
              aria-label="Source"
              className={PANE_SELECT}
              selectorIcon
              value={source}
              onValueChange={(value) => setSource(value as typeof source)}
              options={[
                { value: "folder", label: "Folder on this computer" },
                { value: "zip", label: "Zip file on this computer" },
                { value: "git", label: "Git repository (https)" },
              ]}
            />
          </Row>
          <FormRow label={source === "git" ? "Repository URL" : "Path"} description={source === "git" ? "Only https:// URLs; no hooks are run." : "Full path on this computer."} htmlFor="plugin-location">
            {source === "git" ? (
              <input id="plugin-location" className={paneInput} value={location} onChange={(event) => setLocation(event.target.value)} placeholder="https://github.com/owner/plugin" autoCapitalize="none" spellCheck={false} required />
            ) : (
              <PathPicker id="plugin-location" mode={source === "zip" ? "file" : "folder"} value={location} onChange={setLocation} placeholder="C:\plugins\my-plugin" />
            )}
          </FormRow>
          <PaneBlock>
            <Button variant="primary" size="sm" type="submit" disabled={busy || !location.trim()}>
              Review plugin
            </Button>
          </PaneBlock>
        </form>
      </PaneCard>

      <PaneQuery query={query}>
        {query.data ? (
          <PaneCard title="Waiting for approval">
              <PaneNote>Read what each plugin will install. MCP servers start programs on your computer.</PaneNote>
              {query.data.proposals.length === 0 ? (
                <PaneBlock>
                  <EmptyState icon={CircleCheck}>No plugins are waiting.</EmptyState>
                </PaneBlock>
              ) : (
                query.data.proposals.map((plugin) => (
                  <PaneBlock key={plugin.name}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-callout font-medium">{plugin.name}</span>
                      <Badge>{plugin.version}</Badge>
                      <Badge tone={plugin.kind === "update" ? "warn" : "neutral"}>{plugin.kind === "update" ? "Update" : "New"}</Badge>
                      {plugin.license ? <Badge>{plugin.license}</Badge> : null}
                    </div>
                    <p className="mt-1 text-footnote text-muted-foreground">{plugin.description}</p>
                    {plugin.origin ? <p className="break-all text-footnote text-muted-foreground">From {plugin.origin}</p> : null}
                    <Components components={plugin.components} />
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => pluginsApi.approve(plugin.name), "Plugin installed")) && (await refresh())}>
                        Approve and install
                      </Button>
                      <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => pluginsApi.reject(plugin.name), "Plugin rejected")) && (await refresh())}>
                        Reject
                      </Button>
                    </div>
                  </PaneBlock>
                ))
              )}
            </PaneCard>

        ) : null}
      </PaneQuery>
    </div>
  );
}

/** Tab Installed: plugin terpasang; `query` menyaring nama/deskripsi. */
export function PluginsInstalled({ query: search = "" }: { query?: string } = {}) {
  const { query, busy, run, refresh } = usePlugins();
  const matches = (plugin: PluginRow) => !search.trim() || `${plugin.name} ${plugin.description}`.toLowerCase().includes(search.trim().toLowerCase());

  return (
    <PaneQuery query={query}>
      {query.data ? (
            <PaneCard title="Installed plugins">
              {query.data.installed.filter(matches).length === 0 ? (
                <PaneBlock>
                  <EmptyState icon={Puzzle}>No plugins installed.</EmptyState>
                </PaneBlock>
              ) : (
                query.data.installed.filter(matches).map((plugin) => (
                  <PaneBlock key={plugin.name}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-callout font-medium">{plugin.name}</span>
                      <Badge>{plugin.version}</Badge>
                      {plugin.license ? <Badge>{plugin.license}</Badge> : null}
                    </div>
                    <p className="mt-1 text-footnote text-muted-foreground">{plugin.description}</p>
                    <Components components={plugin.components} />
                    <div className="mt-3">
                      <Button size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={async () => {
                          if ((await confirmAction(`${plugin.name} is removed along with its skills and MCP servers.`, { title: "Remove plugin?", confirmLabel: "Remove", destructive: true }))) {
                            if (await run(() => pluginsApi.remove(plugin.name), "Plugin removed")) await refresh();
                          }
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  </PaneBlock>
                ))
              )}
            </PaneCard>
      ) : null}
    </PaneQuery>
  );
}
