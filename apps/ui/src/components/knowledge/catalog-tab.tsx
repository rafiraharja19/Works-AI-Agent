import { useEffect, useRef, useState } from "react";
import { CodeView } from "@/components/code-view";
import { useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { SwitchRow } from "@/components/ui/switch";
import { CircleCheck, Sparkles } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { EmptyState } from "@/components/ui/empty-state";
import { autoApproveApi, catalogApi, recommendedApi, type CatalogImport, type CatalogItem, type RecommendedItem, type SyncResult, type UpdateCheck } from "@/lib/knowledge-api";
import { RISK, catalogApprovalText } from "@/lib/catalog";
import { confirmAction } from "@/lib/confirm";
import { cn } from "@/lib/utils";

function ItemCard({ item }: { item: CatalogItem }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const [open, setOpen] = useState(false);
  const detail = useQuery({ queryKey: ["catalog-item", item.id], queryFn: () => catalogApi.detail(item.id), enabled: open });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["catalog"] });
    await queryClient.invalidateQueries({ queryKey: ["skills"] });
  };
  const risk = RISK[item.risk];

  return (
    <li className="py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{item.name}</span>
        <Badge tone={risk.tone}>{risk.label}</Badge>
        {item.has_scripts ? <Badge>{item.runtimes.join(", ") || "scripts"}</Badge> : <Badge>Instructions only</Badge>}
        {item.license ? <Badge>{item.license}</Badge> : null}
        {item.auto_approved ? <Badge tone="good">Auto-approved</Badge> : null}
        {item.install_as ? <Badge>{`Installed as ${item.install_as}`}</Badge> : null}
      </div>
      <p className="mt-1 text-body text-muted-foreground">{item.summary}</p>
      {item.url ? (
        <p className="mt-1 break-all font-mono text-footnote text-muted-foreground">
          {item.url}
          {item.subdir && item.subdir !== "." ? ` · ${item.subdir}` : ""}
          {item.commit_sha ? ` @ ${item.commit_sha.slice(0, 7)}` : ""}
        </p>
      ) : null}
      {item.api_hosts.length > 0 ? <p className="mt-1 text-footnote text-muted-foreground">Talks to: {item.api_hosts.join(", ")}</p> : null}
      {item.env_names.length > 0 ? <p className="mt-1 text-footnote text-muted-foreground">Reads: {item.env_names.join(", ")}</p> : null}
      {item.warnings?.map((warning) => (
        <p key={warning} className="mt-1 text-footnote text-warning-text">
          {warning}
        </p>
      ))}
      {item.review_status === "queued" || item.review_status === "new" ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? "Hide contents" : "Review contents"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || !open || !detail.data || Boolean(detail.data.install_problem)}
            title={open ? undefined : "Review the contents first"}
            onClick={async () => {
              if (!detail.data) return;
              if (!(await confirmAction(catalogApprovalText(item, detail.data.will_install_as ? null : detail.data.installed_revision, detail.data.will_install_as), { title: "Approve skill?", confirmLabel: "Approve" }))) return;
              if (await run(() => catalogApi.approve(item.id), "Skill approved")) await refresh();
            }}
          >
            Approve
          </Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => catalogApi.reject(item.id), "Item rejected")) && (await refresh())}>
            Reject
          </Button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge tone={item.review_status === "approved" ? "good" : "neutral"}>{item.review_status === "approved" ? "Approved" : "Rejected"}</Badge>
          <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => catalogApi.remove(item.id), "Item removed")) && (await refresh())}>
            Remove from catalog
          </Button>
        </div>
      )}
      {open ? (
        <div className="mt-2 rounded-lg border border-border p-2">
          <QueryState query={detail}>
            {detail.data ? (
              <>
                {detail.data.install_problem ? <p className="text-body text-destructive-text">{detail.data.install_problem}</p> : null}
                {detail.data.will_install_as ? (
                  <p className="text-body text-warning-text">
                    The name &quot;{item.name}&quot; is already used by another source, so this installs as <span className="font-mono">{detail.data.will_install_as}</span>. Your existing skill is not touched.
                  </p>
                ) : detail.data.installed_revision !== null ? (
                  <p className="text-body text-warning-text">A version is already installed (revision {detail.data.installed_revision}); approving replaces it.</p>
                ) : null}
                {detail.data.findings.length > 0 ? (
                  <>
                    <p className="text-body font-semibold">What the scripts do</p>
                    <ul className="mt-1 space-y-0.5 text-footnote text-muted-foreground">
                      {detail.data.findings.map((finding) => (
                        <li key={`${finding.category}-${finding.file}-${finding.line}`}>
                          <span className="font-mono">{finding.file}{finding.line ? `:${finding.line}` : ""}</span> · {finding.category.replace(/_/g, " ")}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <p className="mt-2 text-body font-semibold">SKILL.md</p>
                <CodeView code={detail.data.content ?? "(empty)"} language="markdown" wrap variant="compact" maxHeight="18rem" label="SKILL.md" className="mt-1 rounded-md" />
                <p className="mt-2 text-footnote text-muted-foreground">Files: {detail.data.files.map((file) => `${file.path} (${file.size} B)`).join(", ") || "none"}</p>
              </>
            ) : null}
          </QueryState>
        </div>
      ) : null}
    </li>
  );
}

function ImportForm({ onImported }: { onImported: (result: CatalogImport) => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const [url, setUrl] = useState("");
  const [subdir, setSubdir] = useState("");

  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        let outcome: CatalogImport | null = null;
        const ok = await run(async () => {
          outcome = await catalogApi.importRepo(url.trim(), subdir.trim() || undefined);
        });
        if (ok && outcome) {
          const result = outcome as CatalogImport;
          onImported(result);
          setUrl("");
          await queryClient.invalidateQueries({ queryKey: ["catalog"] });
        }
      }}
    >
      <Field label="Repository URL" hint="https:// only. Up to 50 skills per repository.">
        <input className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} required inputMode="url" placeholder="https://github.com/user/skills" spellCheck={false} />
      </Field>
      <Field label="Subfolder" hint="Optional: only scan this folder of the repository.">
        <input className={inputClass} value={subdir} onChange={(e) => setSubdir(e.target.value)} spellCheck={false} />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" disabled={busy || !url.trim()}>
          Scan repository
        </Button>
      </div>
    </form>
  );
}

const STATE_LABEL: Record<RecommendedItem["state"], string> = { available: "Not installed", queued: "Waiting for review", approved: "Installed", rejected: "Rejected", new: "Changed, review again" };
const WINDOWS_LABEL: Record<RecommendedItem["windows"], string> = { ok: "Works on Windows", needs_bins: "Needs extra programs", unsupported: "Not for Windows" };

function RecommendedRow({ item, update, highlight }: { item: RecommendedItem; update?: UpdateCheck; highlight?: boolean }) {
  const queryClient = useQueryClient();
  const ref = useRef<HTMLLIElement>(null);
  const [flash, setFlash] = useState(false);
  // Pola sorot sama dengan kartu subagen (6.6): garis aksen 1,2 dtk; mockup tidak mengatur sorot item katalog.
  useEffect(() => {
    if (!highlight) return;
    setFlash(true);
    ref.current?.scrollIntoView?.({ block: "nearest" });
    const timer = setTimeout(() => setFlash(false), 1200);
    return () => clearTimeout(timer);
  }, [highlight]);
  const { busy, run } = useAction({ quiet: true });
  const canInstall = item.installable && item.state === "available" && item.windows !== "unsupported";
  const canReset = item.state === "rejected" && Boolean(item.catalog_id);

  return (
    <li
      ref={ref}
      data-catalog-item={item.id}
      data-active={flash ? "" : undefined}
      className={cn("-mx-2 rounded-lg px-2 py-3 outline outline-1 -outline-offset-1 transition-colors duration-(--duration-fast) first:-mt-1.5 first:pt-1.5 motion-reduce:transition-none", flash ? "outline-accent" : "outline-transparent")}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{item.id}</span>
        <Badge>{item.kind}</Badge>
        <Badge>{`Tier ${item.tier}`}</Badge>
        <Badge>{item.license}</Badge>
        <Badge tone={item.windows === "ok" ? "good" : item.windows === "unsupported" ? "bad" : "warn"}>{WINDOWS_LABEL[item.windows]}</Badge>
        <Badge tone={item.state === "approved" ? "good" : "neutral"}>{STATE_LABEL[item.state]}</Badge>
        {item.source === "folder" ? <Badge>From your folder</Badge> : null}
        {item.auto_approved ? <Badge tone="good">Auto-approved</Badge> : null}
      </div>
      {item.summary ? <p className="mt-1 text-body text-muted-foreground">{item.summary}</p> : null}
      <p className="mt-1 break-all font-mono text-footnote text-muted-foreground">
        {item.repo}
        {item.path ? ` · ${item.path}` : ""} @ {item.commit_sha.slice(0, 7)}
      </p>
      {item.unmet.length > 0 ? (
        <p className="mt-1 text-footnote text-warning-text">Missing: {item.unmet.map((need) => (need.hint ? `${need.name} (${need.hint})` : need.name)).join(", ")}</p>
      ) : null}
      {update?.update_available ? <p className="mt-1 text-footnote text-muted-foreground">A newer version exists upstream. It arrives with the next app update and must be approved again.</p> : null}
      {update?.error ? <p className="mt-1 text-footnote text-muted-foreground">Could not reach the repository to check for updates.</p> : null}
      {canReset ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              if (await run(() => catalogApi.remove(item.catalog_id as string), "Reset. You can install it again.")) await queryClient.invalidateQueries({ queryKey: ["catalog"] });
            }}
          >
            Reset
          </Button>
          <span className="text-footnote text-muted-foreground">You rejected this item. Reset lets Install and Sync consider it again.</span>
        </div>
      ) : null}
      {canInstall ? (
        <div className="mt-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              if (await run(() => recommendedApi.install(item.id), "Queued for review. Nothing is active yet.")) {
                await queryClient.invalidateQueries({ queryKey: ["catalog"] });
              }
            }}
          >
            Install
          </Button>
        </div>
      ) : null}
    </li>
  );
}

const SYNC_LABEL: Record<SyncResult["status"], string> = {
  approved: "Approved automatically",
  verified: "Verified, waiting for you",
  queued: "Waiting for you",
  failed: "Failed a check",
  invalid: "Invalid manifest",
  skipped: "Already handled",
  deferred: "Next sync",
  already_installed: "Already installed",
};

function AutoApproveCard() {
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: ["catalog", "auto-approve"],
    queryFn: autoApproveApi.get,
    refetchInterval: (query) => (query.state.data?.sync.status === "running" ? 2000 : false),
  });
  const { busy, run } = useAction({ quiet: true });
  const [folder, setFolder] = useState("");
  const data = status.data;
  const running = data?.sync.status === "running";
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["catalog"] });
    await queryClient.invalidateQueries({ queryKey: ["skills"] });
    await queryClient.invalidateQueries({ queryKey: ["mcp"] });
  };

  return (
    <Card
      title="Your manifest folder"
      description="Add items without waiting for an app update: put manifest files (.json) in this folder and sync. Every item is checked by machine first (source, license, pinned and old-enough packages, no install scripts, no hidden instructions or secrets). Servers are registered but never started automatically."
      actions={
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || running}
          onClick={async () => {
            if (await run(() => autoApproveApi.sync(), "Sync started")) await queryClient.invalidateQueries({ queryKey: ["catalog", "auto-approve"] });
          }}
        >
          {running ? "Syncing…" : "Sync now"}
        </Button>
      }
    >
      <QueryState query={status}>
        {data ? (
          <div className="space-y-3">
            <SwitchRow
              label="Approve verified items automatically"
              checked={data.enabled}
              disabled={busy}
              onCheckedChange={async (enabled) => {
                if (enabled && !(await confirmAction("Items from your folder that pass every check will be installed without asking you. Tool calls still ask, servers are not started for you, and you can revoke everything with one click.", { title: "Approve verified items automatically?", confirmLabel: "Turn on" }))) return;
                if (await run(() => autoApproveApi.save({ enabled }), enabled ? "Auto-approve on" : "Auto-approve off")) await queryClient.invalidateQueries({ queryKey: ["catalog", "auto-approve"] });
              }}
            />
            <p className="text-footnote text-muted-foreground">
              Off by default. Folder: <span className="break-all font-mono">{data.folder}</span>
              {data.folder_exists ? ` · ${data.items} valid ${data.items === 1 ? "item" : "items"}` : " · the folder does not exist yet"}
            </p>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                if (await run(() => autoApproveApi.save({ folder: folder.trim() || null }), folder.trim() ? "Folder saved" : "Folder reset")) {
                  setFolder("");
                  await queryClient.invalidateQueries({ queryKey: ["catalog"] });
                }
              }}
            >
              <Field label="Manifest folder" hint="Absolute path. Leave empty to use the default.">
                <input className={inputClass} value={folder} onChange={(event) => setFolder(event.target.value)} spellCheck={false} />
              </Field>
              <Button type="submit" size="sm" variant="secondary" disabled={busy}>
                Save folder
              </Button>
            </form>
            {data.errors.length > 0 ? (
              <ul className="space-y-0.5 text-footnote text-warning-text">
                {data.errors.map((error) => (
                  <li key={`${error.file}-${error.id}-${error.message}`}>
                    <span className="font-mono">{error.file}</span>
                    {error.id ? ` · ${error.id}` : ""}: {error.message}
                  </li>
                ))}
              </ul>
            ) : null}
            {data.sync.status !== "idle" ? (
              <div className="rounded-lg border border-border p-2 text-footnote">
                <p className="font-semibold">{running ? `Syncing… ${data.sync.done} of ${data.sync.total}` : data.sync.status === "failed" ? "The last sync stopped" : "Last sync"}</p>
                {data.sync.error ? <p className="mt-1 text-warning-text">{data.sync.error}</p> : null}
                <ul className="mt-1 space-y-0.5 text-muted-foreground">
                  {data.sync.results.map((result) => (
                    <li key={`${result.id}-${result.status}`}>
                      <span className="font-mono">{result.id}</span> · {SYNC_LABEL[result.status]}
                      {result.status === "failed" || result.status === "invalid" || result.status === "queued" ? `: ${result.detail}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || running}
                onClick={async () => {
                  if (!(await confirmAction("Everything that was approved automatically and not changed by you is removed. Items you approved yourself are not touched.", { title: "Revoke auto-approved items?", confirmLabel: "Revoke" }))) return;
                  if (await run(() => autoApproveApi.revoke(), "Auto-approved items revoked")) await refresh();
                }}
              >
                Revoke auto-approved
              </Button>
            </div>
          </div>
        ) : null}
      </QueryState>
    </Card>
  );
}

function RecommendedView() {
  const recommended = useQuery({ queryKey: ["catalog", "recommended"], queryFn: recommendedApi.list });
  const { busy, run } = useAction({ quiet: true });
  const [updates, setUpdates] = useState<Record<string, UpdateCheck>>({});
  const focus = useRouterState({ select: (state) => (state.location.search as { item?: string }).item });
  const queryClient = useQueryClient();
  const items = recommended.data?.items ?? [];
  const manifest = recommended.data?.manifest;

  return (
    <>
    <AutoApproveCard />
    <Card
      title="Recommended"
      description="A short list of skills, servers and plugins checked by the Works team and pinned to an exact version. Install only queues an item; you still review and approve it before anything runs."
      actions={
        <div className="flex gap-2">
          {manifest?.refresh_available ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                if (await run(() => recommendedApi.refresh())) await queryClient.invalidateQueries({ queryKey: ["catalog", "recommended"] });
              }}
            >
              Refresh list
            </Button>
          ) : null}
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            let found: UpdateCheck[] = [];
            const ok = await run(async () => {
              found = await recommendedApi.checkUpdates();
            }, "Checked for updates");
            if (ok) setUpdates(Object.fromEntries(found.map((entry) => [entry.id, entry])));
          }}
        >
          Check for updates
        </Button>
        </div>
      }
    >
      <QueryState query={recommended}>
        {manifest ? <p className="mb-2 text-footnote text-muted-foreground">{manifest.source === "remote" ? `List #${manifest.sequence}, updated from the web and checked against your signing key.` : "List shipped with this version of Works."}</p> : null}
        {items.length > 0 ? (
          <ul className="divide-y divide-border">{items.map((item) => <RecommendedRow key={item.id} item={item} update={updates[item.id]} highlight={item.id === focus} />)}</ul>
        ) : (
          <EmptyState icon={Sparkles}>No recommended items yet.</EmptyState>
        )}
      </QueryState>
    </Card>
    </>
  );
}

type CatalogView = "recommended" | "queued" | "installed";

export function CatalogTab() {
  const [view, setView] = useState<CatalogView>("recommended");
  const queued = useQuery({ queryKey: ["catalog", "queued"], queryFn: () => catalogApi.list("queued") });
  const approved = useQuery({ queryKey: ["catalog", "approved"], queryFn: () => catalogApi.list("approved") });
  const [lastImport, setLastImport] = useState<CatalogImport | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label="Catalog sections"
        value={view}
        onChange={setView}
        options={[
          { value: "recommended", label: "Recommended" },
          { value: "queued", label: `Queued${queued.data?.length ? ` (${queued.data.length})` : ""}` },
          { value: "installed", label: "Installed" },
        ]}
      />
      {view === "recommended" ? <RecommendedView /> : null}
      {view === "queued" ? (
        <>
      <Card title="Import from a repository" description="Works downloads the repository, checks every skill in it, and rates each script by what its code does, not by what its README says. Nothing is installed until you approve it below.">
        <ImportForm onImported={setLastImport} />
        {lastImport && lastImport.skipped.length > 0 ? (
          <div className="mt-3 rounded-lg border border-border p-2 text-footnote">
            <p className="font-semibold">Skipped ({lastImport.skipped.length})</p>
            <ul className="mt-1 space-y-0.5 text-muted-foreground">
              {lastImport.skipped.map((entry) => (
                <li key={entry.path}>
                  <span className="font-mono">{entry.path}</span> · {entry.code.replace(/_/g, " ")}
                </li>
              ))}
            </ul>
            {lastImport.truncated ? <p className="mt-1 text-warning-text">The repository has more than 50 skills; only the first 50 were checked.</p> : null}
          </div>
        ) : null}
      </Card>
      <Card title={`Waiting for review${queued.data?.length ? ` (${queued.data.length})` : ""}`} description="Review the risk, what the scripts do, and the contents, then approve or reject.">
        <QueryState query={queued}>
          {queued.data && queued.data.length > 0 ? <ul className="divide-y divide-border">{queued.data.map((item) => <ItemCard key={item.id} item={item} />)}</ul> : <EmptyState icon={CircleCheck}>Nothing is waiting.</EmptyState>}
        </QueryState>
      </Card>
        </>
      ) : null}
      {view === "installed" ? (
        <Card
          title={`Installed from the catalog${approved.data?.length ? ` (${approved.data.length})` : ""}`}
          description="Skills you installed from here. Scripts of an installed skill may reach the hosts listed, and only inside the sandbox."
        >
          <QueryState query={approved}>
            {approved.data && approved.data.length > 0 ? (
              <ul className="divide-y divide-border">{approved.data.map((item) => <ItemCard key={item.id} item={item} />)}</ul>
            ) : (
              <EmptyState icon={CircleCheck}>Nothing installed from the catalog yet.</EmptyState>
            )}
          </QueryState>
        </Card>
      ) : null}
    </div>
  );
}
