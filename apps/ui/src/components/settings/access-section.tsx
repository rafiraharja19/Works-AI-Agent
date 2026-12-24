import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CodeView } from "@/components/code-view";
import { Button } from "@/components/ui/button";
import { PathPicker } from "@/components/ui/path-picker";
import { foldersApi, mcpApi, outsideApi, mcpApprovalText, mcpCommandLine, mcpRiskText, parseEnvRefs, type AllowedFolder, type McpServer, type McpServerInput } from "@/lib/settings-api";
import { Badge, Field, FormRow, PaneCard, PaneRow, QueryState, Row, inputClass, textareaClass, useAction } from "@/components/kit";
import { Folder, FolderX, Plug, Settings } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { BrandLogo } from "@/components/provider-logo";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { grantFolder } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { ProjectInstructionsCard } from "@/components/settings/project-instructions-card";
import { PANE_SELECT } from "@/components/settings/pane-form";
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
        <Button size={24} variant="secondary" aria-expanded={adding} onClick={() => setAdding((open) => !open)}>
          Add folder
        </Button>
      }
    >
      <QueryState query={query}>
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote text-muted-foreground">The only places Works may read or write files and run commands in. Everything else is refused. Read-only folders can never be written.</p>
        {query.data && query.data.length > 0 ? (
          query.data.map((folder) => {
            const { name, parent } = splitPath(folder.path);
            return (
              <PaneRow key={folder.path} label={name} hint={parent}>
                <Folder aria-hidden="true" className="icon-md order-first text-muted-foreground" />
                <Badge tone={folder.access === "readwrite" ? "warn" : "neutral"}>{folder.access === "readwrite" ? "Read and write" : "Read only"}</Badge>
                <Button
                  size={24}
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if ((await confirmAction(`Works can no longer read or write in ${folder.path}.`, { title: "Revoke folder access?", confirmLabel: "Revoke", destructive: true })) && (await run(() => foldersApi.remove(folder.path), "Folder access revoked"))) await refresh();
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
              let added = false;
              await run(async () => {
                added = await grantFolder({ kind: "allowed", path: path.trim(), access });
                if (added) toast.success("Folder allowed");
              });
              if (added) {
                setPath("");
                setAdding(false);
                await refresh();
              }
            }}
          >
            <FormRow label="Folder path" htmlFor="allowed-folder-path">
              <PathPicker id="allowed-folder-path" mode="folder" value={path} onChange={setPath} placeholder={"D:\\Projects\\notes"} />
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
              <Button variant="primary" size={24} type="submit" disabled={busy || !path.trim()}>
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
      badge={<span className="rounded-full bg-accent-soft px-1.5 text-caption font-medium text-accent-link">New</span>}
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
      className="mt-3 grid gap-3 rounded-lg border-hairline p-3 sm:grid-cols-2"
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
      <Field className="sm:col-span-2" label="Environment secrets" hint={env.error ?? "One per line: NAME=secret:key_name. Values come from keys saved in Models & keys; nothing else is passed to the server."}>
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
        <Button size={24} type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button size={24} type="submit" variant="secondary" disabled={busy || Boolean(env.error)}>
          Register
        </Button>
      </div>
    </form>
  );
}

/** Satu baris variabel di dialog (pola VariableRow): nama + pill Set/Missing, input rahasia, hint di bawah. */
function VariableRow({ server, item, onChanged }: { server: McpServer; item: { name: string; ref: string; set: boolean; per_server: boolean }; onChanged: () => Promise<unknown> | void }) {
  const { busy, run } = useAction();
  const [value, setValue] = useState("");
  const id = `mcp-var-${server.id}-${item.name}`;
  return (
    <div className="flex flex-col gap-1.5 border-t-[0.5px] border-border py-2.5 first:border-t-0">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="font-mono text-callout text-foreground">{item.name}</label>
        <Badge tone={item.set ? "good" : "warn"}>{item.set ? "Set" : "Missing"}</Badge>
        {item.per_server && item.set ? (
          <Button
            className="ml-auto"
            size={24}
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
      </div>
      <form
        className="flex items-center gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await run(() => mcpApi.setEnv(server.id, item.name, value), "Value saved")) {
            setValue("");
            await onChanged();
          }
        }}
      >
        <input id={id} className={inputClass} type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder={item.set ? "Enter a new value" : "Paste the value"} autoComplete="new-password" spellCheck={false} />
        <Button type="submit" size={24} variant="secondary" disabled={busy || value.length === 0}>
          Save value
        </Button>
      </form>
      <p className="text-footnote leading-[1.45] text-muted-foreground">{item.per_server ? "Stored encrypted for this server only. It is never shown again." : `Now read from ${item.ref}. Saving a value here stores one for this server only.`}</p>
    </div>
  );
}

/** Dialog Configure (14b, pola custom connector): satu baris per variabel yang dideklarasikan; "Add variable…" terlipat di Advanced. */
function McpConfigureDialog({ server, open, onClose, onChanged }: { server: McpServer; open: boolean; onClose: () => void; onChanged: () => Promise<unknown> | void }) {
  const { busy, run } = useAction();
  const [advanced, setAdvanced] = useState(false);
  const [variable, setVariable] = useState("");
  const [value, setValue] = useState("");
  const env = server.manifest?.env ?? [];
  const valid = /^[A-Za-z_][A-Za-z0-9_]*$/.test(variable.trim()) && value.length > 0;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="inline-flex items-center gap-2">
            <BrandLogo name={server.id} />
            Configure {server.id}
          </DialogTitle>
          <DialogDescription>Values are stored encrypted on this computer and are never shown again.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto">
          {env.map((item) => (
            <VariableRow key={item.name} server={server} item={item} onChanged={onChanged} />
          ))}
          <div className="border-t-[0.5px] border-border pt-2.5">
            <Button size={24} variant="secondary" aria-expanded={advanced} onClick={() => setAdvanced((o) => !o)}>
              Advanced
            </Button>
            {advanced ? (
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (await run(() => mcpApi.setEnv(server.id, variable.trim(), value), "Value saved")) {
                    setVariable("");
                    setValue("");
                    await onChanged();
                  }
                }}
              >
                <FormRow label="Add variable…" htmlFor={`mcp-env-name-${server.id}`}>
                  <input id={`mcp-env-name-${server.id}`} className={inputClass} value={variable} onChange={(e) => setVariable(e.target.value)} placeholder="SERVICE_TOKEN" spellCheck={false} autoComplete="off" />
                </FormRow>
                <FormRow label="Value" description="Stored encrypted for this server only. It is never shown again." htmlFor={`mcp-env-value-${server.id}`}>
                  <input id={`mcp-env-value-${server.id}`} className={inputClass} type="password" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="new-password" />
                </FormRow>
                <div className="flex justify-end pt-2">
                  <Button type="submit" size={24} variant="secondary" disabled={busy || !valid}>
                    Add variable
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Ringkasan env di rincian server + tombol Configure; tersembunyi bila server tidak mendeklarasikan env. */
function McpEnvEditor({ server, onChanged }: { server: McpServer; onChanged: () => Promise<unknown> | void }) {
  const [open, setOpen] = useState(false);
  const env = server.manifest?.env ?? [];
  if (env.length === 0) return null;
  const missing = env.filter((item) => !item.set).length;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote">
        <span className="text-muted-foreground">{env.length === 1 ? "1 variable" : `${env.length} variables`}</span>
        <Badge tone={missing ? "warn" : "good"}>{missing ? `${missing} missing` : "All set"}</Badge>
        <Button className="ml-auto" size={24} variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          Configure variables
        </Button>
      </div>
      <McpConfigureDialog server={server} open={open} onClose={() => setOpen(false)} onChanged={onChanged} />
    </>
  );
}

const MCP_ERRORS: Record<string, string> = {
  tools_changed: "The tools this server offers changed since you approved it. Review it and approve again to use it.",
  command_changed: "The command changed since you approved it. Review it and approve again to run it.",
  env_denied: "This server maps an application secret, which is not allowed.",
};

type McpKind = "connected" | "signin" | "error" | "pending" | "other";
type McpTone = "good" | "warn" | "bad" | "neutral";

/** Satu status ringkas per server untuk daftar dan filter (mockup 14b `#p-conn`): Connected / Needs sign-in / Error / Pending. */
function mcpState(server: McpServer): { kind: McpKind; label: string; tone: McpTone; reason: string | null } {
  const error = server.runtime?.error && !server.runtime.needs_sign_in ? (MCP_ERRORS[server.runtime.error] ?? server.runtime.error) : null;
  if (server.status === "denied") return { kind: "other", label: "Denied", tone: "bad", reason: null };
  if (server.status === "disabled") return { kind: "other", label: "Disabled", tone: "neutral", reason: null };
  if (server.status === "pending") return { kind: "pending", label: "Pending", tone: "neutral", reason: "Waiting for approval" };
  if (server.reapproval) return { kind: "error", label: "Error", tone: "bad", reason: error ?? "Changed since approval" };
  if (server.auth === "oauth" && (server.oauth?.waiting || !server.oauth?.signed_in || server.runtime?.needs_sign_in)) {
    return { kind: "signin", label: server.oauth?.waiting ? "Waiting for sign-in" : "Needs sign-in", tone: "warn", reason: server.oauth?.waiting ? null : "Sign in to use this server." };
  }
  if (error) return { kind: "error", label: "Error", tone: "bad", reason: error };
  if (server.runtime?.connected) return { kind: "connected", label: "Connected", tone: "good", reason: null };
  return { kind: "pending", label: "Pending", tone: "neutral", reason: "Not connected" };
}

const MCP_DOT: Record<McpTone, string> = { good: "bg-success", warn: "bg-warning", bad: "bg-status-danger", neutral: "bg-muted-foreground" };

const MCP_FILTERS = [
  { value: "all", label: "All" },
  { value: "connected", label: "Connected" },
  { value: "signin", label: "Needs sign-in" },
  { value: "error", label: "Error" },
  { value: "pending", label: "Pending" },
] as const;
type McpFilter = (typeof MCP_FILTERS)[number]["value"];

async function approveServer(server: McpServer, run: ReturnType<typeof useAction>["run"], refresh: () => Promise<unknown>) {
  const changed = server.reapproval ? "It changed since you approved it (its command or its tools).\n\n" : "";
  const advisory = server.transport === "stdio" ? await mcpApi.advisory(server.id).catch(() => null) : null; // gagal = "Not checked"; server tetap menilai lagi saat disetujui
  // Malware: tidak ada kartu untuk disetujui; approve ditolak server (409 package_malware) dan galatnya tampil lewat `run`.
  if (advisory?.status === "malware") {
    await run(() => mcpApi.approve(server.id));
    await refresh();
    return;
  }
  if (!(await confirmAction(`${changed}${mcpApprovalText(server, advisory ?? undefined)}`, { title: "Approve connector?", confirmLabel: "Approve", code: mcpCommandLine(server) }))) return;
  if (await run(() => mcpApi.approve(server.id), "Server approved")) await refresh();
}

/** Rincian satu server (env, tool, galat, aksi): terbuka di tempat di bawah barisnya, tanpa dialog bersarang. */
function McpDetail({ server, onClose, refresh }: { server: McpServer; onClose: () => void; refresh: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const state = mcpState(server);
  const tools = server.runtime?.tools?.length;
  const note = "border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote";
  return (
    <div role="region" aria-label={`Settings for ${server.id}`} className="border-t-[0.5px] border-border bg-surface">
      <div className={note}>
        <div className="min-w-0">
          <CodeView code={server.transport === "stdio" ? [server.command, ...server.args].filter(Boolean).join(" ") : (server.url ?? "")} variant="compact" label="Command" className="rounded-control" />
        </div>
      </div>
      <div className={`${note} flex flex-wrap items-center gap-2`}>
        {server.reapproval ? <Badge tone="warn">Changed since approval</Badge> : null}
        {tools !== undefined && server.runtime?.connected ? <Badge tone="good">{`${tools} tools`}</Badge> : null}
        <Badge>{server.trust === "read" ? "Read-only tools auto-run" : "Ask every time"}</Badge>
        {server.auth === "oauth" && server.oauth?.signed_in ? <Badge tone="good">Signed in</Badge> : null}
      </div>
      {server.transport === "stdio" ? <McpEnvEditor server={server} onChanged={refresh} /> : null}
      {server.manifest?.catalog ? (
        <p className={`${note} text-muted-foreground`}>
          {mcpRiskText(server.manifest.catalog)}
        </p>
      ) : null}
      {state.kind === "error" && state.reason ? <p className={`${note} text-destructive-text`}>{state.reason}</p> : null}
      {server.runtime?.warnings?.map((warning) => (
        <p key={warning} className={`${note} text-warning-text`}>{warning}</p>
      ))}
      <div className={`${note} flex flex-wrap justify-end gap-2`}>
        {server.status !== "approved" || server.reapproval ? (
          <Button size={24} variant="secondary" disabled={busy} onClick={() => approveServer(server, run, refresh)}>
            Approve
          </Button>
        ) : null}
        {server.auth === "oauth" && server.status === "approved" && !server.oauth?.waiting ? (
          server.oauth?.signed_in && server.runtime?.connected ? (
            <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => mcpApi.signOut(server.id), "Signed out")) && (await refresh())}>
              Sign out
            </Button>
          ) : (
            <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => mcpApi.startOAuth(server.id), "Your browser is opening the sign-in page")) && (await refresh())}>
              Sign in
            </Button>
          )
        ) : null}
        {server.status !== "denied" ? (
          <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => mcpApi.deny(server.id), "Server denied")) && (await refresh())}>
            Deny
          </Button>
        ) : null}
        <Button
          size={24}
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if ((await confirmAction(`"${server.id}" is removed from your servers.`, { title: "Delete server?", confirmLabel: "Delete", destructive: true })) && (await run(() => mcpApi.remove(server.id), "Server deleted"))) {
              await refresh();
              onClose();
            }
          }}
        >
          Delete
        </Button>
      </div>
    </div>
  );
}

function McpCard() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["mcp"],
    queryFn: mcpApi.list,
    refetchInterval: (current) => (current.state.data?.some((server) => server.oauth?.waiting) ? 2000 : false), // sambil menunggu login di browser
  });
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<McpFilter>("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["mcp"] });
  const all = query.data ?? [];
  const counts = (kind: McpFilter) => (kind === "all" ? all.length : all.filter((server) => mcpState(server).kind === kind).length);
  const shown = all.filter((server) => (filter === "all" || mcpState(server).kind === filter) && server.id.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <PaneCard title="Connectors" actions={<Button size={24} variant="secondary" onClick={() => setAdding(true)}>Register server</Button>}>
      <QueryState query={query}>
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">External tool servers. A server never runs until you approve it, and approving it lets it run the command shown in its settings on this computer.</p>
        {all.length > 0 ? (
          <>
            <div className="border-t-[0.5px] border-border px-3.5 py-2">
              <ListToolbar query={search} onQueryChange={setSearch} searchLabel="Search servers" placeholder="Search servers…" count={`${shown.length} of ${all.length}`} />
            </div>
            <div className="px-3.5 pb-2.5">
              <Select aria-label="Filter servers by status" className={`${PANE_SELECT} w-auto`} value={filter} onValueChange={(next) => setFilter(next as McpFilter)} options={MCP_FILTERS.map((item) => ({ value: item.value, label: `${item.label} ${counts(item.value)}` }))} />
            </div>
            <ul>
              {shown.map((server) => {
                const state = mcpState(server);
                const needsApproval = server.status === "pending" || Boolean(server.reapproval);
                const canSignIn = server.auth === "oauth" && server.status === "approved" && !server.reapproval && !server.oauth?.waiting && state.kind === "signin";
                return (
                  <li key={server.id} className="border-t-[0.5px] border-border text-callout">
                    <div className="flex min-h-10 items-center gap-2.5 px-3.5">
                    <span aria-hidden="true" className={`size-[7px] shrink-0 rounded-full ${MCP_DOT[state.tone]}`} />
                    <BrandLogo name={server.id} />
                    <span className="flex min-w-0 flex-1 flex-col py-1.5 leading-[1.35]">
                      <span className="truncate">{server.id}</span>
                      {state.reason ? <span className="text-footnote text-muted-foreground">{state.reason}</span> : null}
                      {server.oauth?.waiting ? (
                        <span className="text-footnote text-muted-foreground">
                          Finish signing in in your browser.{" "}
                          {server.oauth.authorization_url ? (
                            <a className="underline" href={server.oauth.authorization_url} target="_blank" rel="noreferrer noopener">
                              Browser did not open? Open the sign-in page.
                            </a>
                          ) : null}
                        </span>
                      ) : null}
                    </span>
                    <Badge tone={state.tone}>{state.label}</Badge>
                    {needsApproval ? (
                      <Button size={24} variant="secondary" disabled={busy} onClick={() => approveServer(server, run, refresh)}>
                        Approve
                      </Button>
                    ) : canSignIn ? (
                      <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => mcpApi.startOAuth(server.id), "Your browser is opening the sign-in page")) && (await refresh())}>
                        Sign in
                      </Button>
                    ) : null}
                    {state.kind === "error" ? (
                      <Button size={24} variant="secondary" aria-expanded={openId === server.id} onClick={() => setOpenId(openId === server.id ? null : server.id)}>
                        Configure
                      </Button>
                    ) : (
                      <IconButton label="Configure" size={28} aria-expanded={openId === server.id} onClick={() => setOpenId(openId === server.id ? null : server.id)}>
                        <Settings aria-hidden="true" />
                      </IconButton>
                    )}
                    </div>
                    {openId === server.id ? <McpDetail server={server} onClose={() => setOpenId(null)} refresh={refresh} /> : null}
                  </li>
                );
              })}
            </ul>
            {shown.length === 0 ? <p className="border-t-[0.5px] border-border px-3.5 py-3 text-footnote text-muted-foreground">No servers match.</p> : null}
          </>
        ) : (
          <div className="border-t-[0.5px] border-border px-3.5 py-3">
            <EmptyState icon={Plug}>No connectors registered.</EmptyState>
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
