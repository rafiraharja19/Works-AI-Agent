import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { foldersApi, mcpApi, outsideApi, mcpApprovalText, parseEnvRefs, type AllowedFolder, type McpServer, type McpServerInput } from "@/lib/settings-api";
import { Badge, Field, FormRow, PaneCard, PaneRow, QueryState, Row, inputClass, textareaClass, useAction } from "@/components/kit";
import { Folder, FolderX, Plug } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { confirmAction } from "@/lib/confirm";
import { ProjectInstructionsCard } from "@/components/settings/project-instructions-card";
import { Select } from "@/components/ui/select";
import { Switch, SwitchRow } from "@/components/ui/switch";

/** Jalur Windows -> nama + induk (mockup 14b: nama, lalu path induk redup). */
function splitPath(path: string) {
  const trimmed = path.replace(/[\\/]+$/, "");
  const cut = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"));
  return cut < 0 ? { name: trimmed || path, parent: "" } : { name: trimmed.slice(cut + 1) || trimmed, parent: trimmed.slice(0, cut + 1) };
}

function FoldersCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["folders"], queryFn: foldersApi.list });
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [path, setPath] = useState("");
  const [access, setAccess] = useState<AllowedFolder["access"]>("read");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["folders"] });

  return (
    <PaneCard
      title="Allowed folders"
      actions={
        <Button size="sm" variant="secondary" aria-expanded={adding} onClick={() => setAdding((open) => !open)}>
          Add folder
        </Button>
      }
    >
      <QueryState query={query}>
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote text-muted-foreground">The only places the agent may read or write files and run commands in. Everything else is refused. Read-only folders can never be written.</p>
        {query.data && query.data.length > 0 ? (
          query.data.map((folder) => {
            const { name, parent } = splitPath(folder.path);
            return (
              <PaneRow key={folder.path} label={name} hint={parent}>
                <Folder aria-hidden="true" className="icon-md order-first text-muted-foreground" />
                <Badge tone={folder.access === "readwrite" ? "warn" : "good"}>{folder.access === "readwrite" ? "Read and write" : "Read only"}</Badge>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if ((await confirmAction(`The agent can no longer read or write in ${folder.path}.`, { title: "Revoke folder access?", confirmLabel: "Revoke", destructive: true })) && (await run(() => foldersApi.remove(folder.path), "Folder access revoked"))) await refresh();
                  }}
                >
                  Revoke
                </Button>
              </PaneRow>
            );
          })
        ) : (
          <div className="border-t-[0.5px] border-border px-3.5 py-3">
            <EmptyState icon={FolderX}>No folders allowed yet, so file and shell tools are unavailable.</EmptyState>
          </div>
        )}
        {adding ? (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (await run(() => foldersApi.add(path.trim(), access), "Folder allowed")) {
                setPath("");
                setAdding(false);
                await refresh();
              }
            }}
          >
            <FormRow label="Folder path" htmlFor="allowed-folder-path">
              <input id="allowed-folder-path" className={inputClass} value={path} onChange={(e) => setPath(e.target.value)} required placeholder={"D:\\Projects\\notes"} />
            </FormRow>
            <Row label="Access">
              <Select
                aria-label="Access"
                className="min-w-40"
                value={access}
                onValueChange={(value) => setAccess(value as AllowedFolder["access"])}
                options={[
                  { value: "read", label: "Read only" },
                  { value: "readwrite", label: "Read and write" },
                ]}
              />
            </Row>
            <div className="flex justify-end border-t-[0.5px] border-border px-3.5 py-[9px]">
              <Button size="sm" type="submit" disabled={busy || !path.trim()}>
                Allow folder
              </Button>
            </div>
          </form>
        ) : null}
      </QueryState>
    </PaneCard>
  );
}

/** Izin membaca di luar folder izin (Fase 16b, K11): hanya mengizinkan agent MEMINTA lewat kartu; menulis di luar tetap tidak pernah boleh. */
function OutsideCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["outside-access"], queryFn: outsideApi.get });
  const { busy, run } = useAction();
  const enabled = query.data?.enabled ?? false;

  return (
    <PaneCard
      title="Outside allowed folders"
      badge={<span className="rounded-full bg-accent/10 px-1.5 text-caption font-medium text-accent-link">New</span>}
      actions={
        <>
          <Switch
            aria-label="Outside allowed folders"
            checked={enabled}
            disabled={busy || !query.data}
            onCheckedChange={async (value) => (await run(() => outsideApi.set(value), value ? "Outside access on" : "Outside access off")) && (await queryClient.invalidateQueries({ queryKey: ["outside-access"] }))}
          />
        </>
      }
    >
      <QueryState query={query}>
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote text-muted-foreground">When on, Works can ask to read a file outside your folders. Every request shows a card first. Writing outside your folders is never allowed.</p>
        {enabled ? <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote text-warning-text">On. Each outside read still needs your approval and is logged.</p> : null}
      </QueryState>
    </PaneCard>
  );
}

const MCP_STATUS: Record<McpServer["status"], { label: string; tone: "good" | "warn" | "bad" | "neutral" }> = {
  pending: { label: "Waiting for approval", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  denied: { label: "Denied", tone: "bad" },
  disabled: { label: "Disabled", tone: "neutral" },
};

export function McpForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [form, setForm] = useState({ id: "", transport: "stdio" as "stdio" | "http", command: "", args: "", cwd: "", url: "", env: "", trust: "ask" as "ask" | "read", oauth: false });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const env = parseEnvRefs(form.env);

  return (
    <form
      className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const input: McpServerInput = {
          id: form.id.trim(),
          transport: form.transport,
          command: form.transport === "stdio" ? form.command.trim() : null,
          args: form.transport === "stdio" ? form.args.split("\n").map((a) => a.trim()).filter(Boolean) : [],
          cwd: form.cwd.trim() || null,
          url: form.transport === "http" ? form.url.trim() : null,
          env_refs: env.value,
          trust: form.trust,
          auth: form.transport === "http" && form.oauth ? "oauth" : "none",
        };
        if (await run(() => mcpApi.add(input), "Server registered. It will not run until you approve it.")) {
          await queryClient.invalidateQueries({ queryKey: ["mcp"] });
          onDone();
        }
      }}
    >
      <Field label="ID" hint="Lowercase letters, digits, and -.">
        <input className={inputClass} value={form.id} onChange={(e) => set("id", e.target.value.toLowerCase())} required pattern="[a-z0-9][a-z0-9-]{0,31}" placeholder="playwright" />
      </Field>
      <Field label="Transport">
        <Select
          aria-label="Transport"
          value={form.transport}
          onValueChange={(value) => set("transport", value as "stdio" | "http")}
          options={[
            { value: "stdio", label: "Local program (stdio)" },
            { value: "http", label: "Remote URL (HTTP)" },
          ]}
        />
      </Field>
      {form.transport === "stdio" ? (
        <>
          <Field label="Command">
            <input className={inputClass} value={form.command} onChange={(e) => set("command", e.target.value)} required placeholder="npx" />
          </Field>
          <Field label="Working folder" hint="Optional.">
            <input className={inputClass} value={form.cwd} onChange={(e) => set("cwd", e.target.value)} />
          </Field>
          <Field className="sm:col-span-2" label="Arguments" hint="One per line. For npx or uvx, pin the package version (name@1.2.3).">
            <textarea className={textareaClass} value={form.args} onChange={(e) => set("args", e.target.value)} spellCheck={false} placeholder={"@playwright/mcp@0.0.83"} />
          </Field>
        </>
      ) : (
        <>
          <Field className="sm:col-span-2" label="URL">
            <input className={inputClass} value={form.url} onChange={(e) => set("url", e.target.value)} required inputMode="url" placeholder="https://example.com/mcp" />
          </Field>
          <SwitchRow
            className="sm:col-span-2"
            checked={form.oauth}
            label="This server needs me to sign in (OAuth)"
            description="After you approve it, press Sign in: your browser opens the server's login page. The URL must start with https://. Tokens are stored encrypted on this computer."
            onCheckedChange={(value) => set("oauth", value)}
          />
        </>
      )}
      <Field className="sm:col-span-2" label="Environment secrets" hint={env.error ?? "One per line: NAME=secret:key_name. Values come from the API keys tab; nothing else is passed to the server."}>
        <textarea className={textareaClass} value={form.env} onChange={(e) => set("env", e.target.value)} spellCheck={false} aria-invalid={Boolean(env.error)} />
      </Field>
      <Field label="Trust" hint="“Ask” means every tool call needs your approval; “Read” lets read-only tools run on their own.">
        <Select
          aria-label="Trust"
          value={form.trust}
          onValueChange={(value) => set("trust", value as "ask" | "read")}
          options={[
            { value: "ask", label: "Ask every time" },
            { value: "read", label: "Allow read-only tools" },
          ]}
        />
      </Field>
      <div className="flex items-end justify-end gap-2">
        <Button size="sm" type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" type="submit" variant="secondary" disabled={busy || Boolean(env.error)}>
          Register
        </Button>
      </div>
    </form>
  );
}

/** Nilai env milik satu server stdio: disimpan di brankas, tidak pernah ditampilkan lagi (hanya "Has a value"). */
function McpEnvEditor({ server, onChanged }: { server: McpServer; onChanged: () => Promise<unknown> | void }) {
  const { busy, run } = useAction();
  const [variable, setVariable] = useState("");
  const [value, setValue] = useState("");
  const env = server.manifest?.env ?? [];
  const valid = /^[A-Za-z_][A-Za-z0-9_]*$/.test(variable.trim()) && value.length > 0;

  return (
    <div className="mt-2 space-y-2">
      {env.length > 0 ? (
        <ul className="space-y-1">
          {env.map((item) => (
            <li key={item.name} className="flex flex-wrap items-center gap-2 text-footnote">
              <span className="font-mono">{item.name}</span>
              <Badge tone={item.set ? "good" : "warn"}>{item.set ? "Has a value" : "No value yet"}</Badge>
              <span className="text-muted-foreground">{item.per_server ? "Stored for this server only" : item.ref}</span>
              {item.per_server ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if (!(await confirmAction(`The stored value of ${item.name} for "${server.id}" is deleted. The server restarts without it.`, { title: "Remove value?", confirmLabel: "Remove", destructive: true }))) return;
                    if (await run(() => mcpApi.clearEnv(server.id, item.name), "Value removed")) await onChanged();
                  }}
                >
                  Remove
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await run(() => mcpApi.setEnv(server.id, variable.trim(), value), "Value saved")) {
            setVariable("");
            setValue("");
            await onChanged();
          }
        }}
      >
        <Field label="Variable">
          <input className={inputClass} value={variable} onChange={(e) => setVariable(e.target.value)} placeholder="SERVICE_TOKEN" spellCheck={false} autoComplete="off" />
        </Field>
        <Field label="Value" hint="Stored encrypted for this server only. It is never shown again.">
          <input className={inputClass} type="password" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="new-password" />
        </Field>
        <Button type="submit" size="sm" variant="secondary" disabled={busy || !valid}>
          Save value
        </Button>
      </form>
    </div>
  );
}

const MCP_ERRORS: Record<string, string> = {
  tools_changed: "The tools this server offers changed since you approved it. Review it and approve again to use it.",
  command_changed: "The command changed since you approved it. Review it and approve again to run it.",
  env_denied: "This server maps an application secret, which is not allowed.",
};

function McpCard() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["mcp"],
    queryFn: mcpApi.list,
    refetchInterval: (current) => (current.state.data?.some((server) => server.oauth?.waiting) ? 2000 : false), // sambil menunggu login di browser
  });
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["mcp"] });

  return (
    <PaneCard title="MCP servers" actions={<Button size="sm" variant="secondary" onClick={() => setAdding(true)}>Register server</Button>}>
      <QueryState query={query}>
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">External tool servers. A server never runs until you approve it, and approving it lets it run the command shown below on this computer.</p>
        {query.data && query.data.length > 0 ? (
          <ul>
            {query.data.map((server) => {
              const status = MCP_STATUS[server.status];
              const tools = server.runtime?.tools?.length;
              return (
                <li key={server.id} className="border-t-[0.5px] border-border px-3.5 py-[9px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{server.id}</span>
                    <Badge tone={status.tone}>{status.label}</Badge>
                    {server.reapproval ? <Badge tone="warn">Changed since approval</Badge> : null}
                    {server.status === "approved" ? <Badge tone={server.runtime?.connected ? "good" : "warn"}>{server.runtime?.connected ? `Connected${tools !== undefined ? ` · ${tools} tools` : ""}` : "Not connected"}</Badge> : null}
                    <Badge>{server.trust === "read" ? "Read-only tools auto-run" : "Ask every time"}</Badge>
                    {server.auth === "oauth" ? <Badge tone={server.oauth?.signed_in ? "good" : "warn"}>{server.oauth?.waiting ? "Waiting for sign-in" : server.oauth?.signed_in ? "Signed in" : "Needs sign-in"}</Badge> : null}
                  </div>
                  <p className="mt-1 break-all font-mono text-footnote text-muted-foreground">{server.transport === "stdio" ? [server.command, ...server.args].filter(Boolean).join(" ") : server.url}</p>
                  {server.transport === "stdio" ? <McpEnvEditor server={server} onChanged={refresh} /> : null}
                  {server.manifest?.catalog ? (
                    <p className="mt-1 text-footnote text-muted-foreground">
                      Risk: {server.manifest.catalog.risk}. {server.manifest.catalog.summary}
                    </p>
                  ) : null}
                  {server.runtime?.error && !server.runtime.needs_sign_in ? <p className="mt-1 text-footnote text-destructive-text">{MCP_ERRORS[server.runtime.error] ?? server.runtime.error}</p> : null}
                  {server.runtime?.warnings?.map((warning) => (
                    <p key={warning} className="mt-1 text-footnote text-warning-text">{warning}</p>
                  ))}
                  {server.oauth?.waiting ? (
                    <p className="mt-1 text-footnote text-muted-foreground">
                      Finish signing in in your browser.{" "}
                      {server.oauth.authorization_url ? (
                        <a className="underline" href={server.oauth.authorization_url} target="_blank" rel="noreferrer noopener">
                          Browser did not open? Open the sign-in page.
                        </a>
                      ) : null}
                    </p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {server.status !== "approved" || server.reapproval ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={async () => {
                          const changed = server.reapproval ? "It changed since you approved it (its command or its tools).\n\n" : "";
                          if (!(await confirmAction(`${changed}${mcpApprovalText(server)}`, { title: "Approve MCP server?", confirmLabel: "Approve" }))) return;
                          if (await run(() => mcpApi.approve(server.id), "Server approved")) await refresh();
                        }}
                      >
                        Approve
                      </Button>
                    ) : null}
                    {server.auth === "oauth" && server.status === "approved" && !server.oauth?.waiting ? (
                      server.oauth?.signed_in && server.runtime?.connected ? (
                        <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => mcpApi.signOut(server.id), "Signed out")) && (await refresh())}>
                          Sign out
                        </Button>
                      ) : (
                        <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => mcpApi.startOAuth(server.id), "Your browser is opening the sign-in page")) && (await refresh())}>
                          Sign in
                        </Button>
                      )
                    ) : null}
                    {server.status !== "denied" ? (
                      <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => mcpApi.deny(server.id), "Server denied")) && (await refresh())}>
                        Deny
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={async () => {
                        if ((await confirmAction(`"${server.id}" is removed from your servers.`, { title: "Delete server?", confirmLabel: "Delete", destructive: true })) && (await run(() => mcpApi.remove(server.id), "Server deleted"))) await refresh();
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="border-t-[0.5px] border-border px-3.5 py-3">
            <EmptyState icon={Plug}>No MCP servers registered.</EmptyState>
          </div>
        )}
        {adding ? (
          <div className="border-t-[0.5px] border-border px-3.5 pb-3.5">
            <McpForm onDone={() => setAdding(false)} />
          </div>
        ) : null}
      </QueryState>
    </PaneCard>
  );
}

export function AccessSection() {
  return (
    <div className="flex flex-col gap-3">
      <FoldersCard />
      <OutsideCard />
      <ProjectInstructionsCard />
      <McpCard />
    </div>
  );
}
