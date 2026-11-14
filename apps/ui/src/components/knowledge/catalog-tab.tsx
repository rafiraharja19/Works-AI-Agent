import { useEffect, useId, useRef, useState } from "react";
import { CodeView } from "@/components/code-view";
import { useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, PaneHeading, QueryState, Row, pageInput, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { Switch } from "@/components/ui/switch";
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
  const reviewing = item.review_status === "queued" || item.review_status === "new";

  return (
    <>
      <Row
        label={<span className="font-semibold">{item.name}</span>}
        description={
          <>
            <span className="mb-0.5 flex flex-wrap items-center gap-2">
              <Badge tone={risk.tone}>{risk.label}</Badge>
              {item.has_scripts ? <Badge>{item.runtimes.join(", ") || "scripts"}</Badge> : <Badge>Instructions only</Badge>}
              {item.license ? <Badge>{item.license}</Badge> : null}
              {item.auto_approved ? <Badge tone="good">Auto-approved</Badge> : null}
              {item.install_as ? <Badge>{`Installed as ${item.install_as}`}</Badge> : null}
            </span>
            <span className="block break-words">{item.summary}</span>
          </>
        }
      />
      {item.url ? (
        <PaneNote className="break-all font-mono">
          {item.url}
          {item.subdir && item.subdir !== "." ? ` · ${item.subdir}` : ""}
          {item.commit_sha ? ` @ ${item.commit_sha.slice(0, 7)}` : ""}
        </PaneNote>
      ) : null}
      {item.api_hosts.length > 0 ? <PaneNote>Talks to: {item.api_hosts.join(", ")}</PaneNote> : null}
      {item.env_names.length > 0 ? <PaneNote>Reads: {item.env_names.join(", ")}</PaneNote> : null}
      {item.warnings?.map((warning) => (
        <PaneNote key={warning} className="text-warning-text">
          {warning}
        </PaneNote>
      ))}
      {reviewing ? (
        <PaneBlock className="flex flex-wrap justify-end gap-2">
          <Button size="page" variant="secondary" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? "Hide contents" : "Review contents"}
          </Button>
          <Button size="page" variant="secondary" disabled={busy} onClick={async () => (await run(() => catalogApi.reject(item.id), "Item rejected")) && (await refresh())}>
            Reject
          </Button>
          <Button
            size="page"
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
        </PaneBlock>
      ) : (
        <PaneBlock className="flex flex-wrap items-center justify-end gap-2">
          <Badge tone={item.review_status === "approved" ? "good" : "neutral"}>{item.review_status === "approved" ? "Approved" : "Rejected"}</Badge>
          <Button size="page" variant="secondary" disabled={busy} onClick={async () => (await run(() => catalogApi.remove(item.id), "Item removed")) && (await refresh())}>
            Remove from catalog
          </Button>
        </PaneBlock>
      )}
      {open ? (
        <PaneBlock>
          <QueryState query={detail}>
            {detail.data ? (
              <>
                {detail.data.install_problem ? <p className="text-destructive-text">{detail.data.install_problem}</p> : null}
                {detail.data.will_install_as ? (
                  <p className="text-warning-text">
                    The name &quot;{item.name}&quot; is already used by another source, so this installs as <span className="font-mono">{detail.data.will_install_as}</span>. Your existing skill is not touched.
                  </p>
                ) : detail.data.installed_revision !== null ? (
                  <p className="text-warning-text">A version is already installed (revision {detail.data.installed_revision}); approving replaces it.</p>
                ) : null}
                {detail.data.findings.length > 0 ? (
                  <>
                    <p className="font-semibold">What the scripts do</p>
                    <ul className="mt-1 space-y-0.5 text-footnote text-muted-foreground">
                      {detail.data.findings.map((finding) => (
                        <li key={`${finding.category}-${finding.file}-${finding.line}`}>
                          <span className="font-mono">{finding.file}{finding.line ? `:${finding.line}` : ""}</span> · {finding.category.replace(/_/g, " ")}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <p className="mt-2 font-semibold">SKILL.md</p>
                <div className="mt-1.5">
                  <CodeView code={detail.data.content ?? "(empty)"} language="markdown" wrap variant="compact" maxHeight="18rem" label="SKILL.md" className="rounded-md" />
                </div>
                <p className="mt-2 text-footnote text-muted-foreground">Files: {detail.data.files.map((file) => `${file.path} (${file.size} B)`).join(", ") || "none"}</p>
              </>
            ) : null}
          </QueryState>
        </PaneBlock>
      ) : null}
    </>
  );
}

function ImportForm({ onImported }: { onImported: (result: CatalogImport) => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const [url, setUrl] = useState("");
  const [subdir, setSubdir] = useState("");

  return (
    <form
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
      <FormRow label="Repository URL" description="https:// only. Up to 50 skills per repository." htmlFor={`${uid}-url`}>
        <input id={`${uid}-url`} className={pageInput} value={url} onChange={(e) => setUrl(e.target.value)} required inputMode="url" placeholder="https://github.com/user/skills" spellCheck={false} />
      </FormRow>
      <FormRow label="Subfolder" description="Optional: only scan this folder of the repository." htmlFor={`${uid}-subdir`}>
        <input id={`${uid}-subdir`} className={pageInput} value={subdir} onChange={(e) => setSubdir(e.target.value)} spellCheck={false} />
      </FormRow>
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        <Button type="submit" size="page" disabled={busy || !url.trim()}>
          Scan repository
        </Button>
      </PaneBlock>
    </form>
  );
}

const STATE_LABEL: Record<RecommendedItem["state"], string> = { available: "Not installed", queued: "Waiting for review", approved: "Installed", rejected: "Rejected", new: "Changed, review again" };
const WINDOWS_LABEL: Record<RecommendedItem["windows"], string> = { ok: "Works on Windows", needs_bins: "Needs extra programs", unsupported: "Not for Windows" };

function RecommendedRow({ item, update, highlight }: { item: RecommendedItem; update?: UpdateCheck; highlight?: boolean }) {
  const queryClient = useQueryClient();
  const ref = useRef<HTMLDivElement>(null);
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
    <div
      ref={ref}
      data-catalog-item={item.id}
      data-active={flash ? "" : undefined}
      className={cn("outline outline-1 -outline-offset-1 transition-colors duration-(--duration-fast) motion-reduce:transition-none", flash ? "outline-accent" : "outline-transparent")}
    >
      <Row
        label={<span className="font-semibold">{item.id}</span>}
        description={
          <>
            <span className="mb-0.5 flex flex-wrap items-center gap-2">
              <Badge>{item.kind}</Badge>
              <Badge>{`Tier ${item.tier}`}</Badge>
              <Badge>{item.license}</Badge>
              <Badge tone={item.windows === "ok" ? "good" : item.windows === "unsupported" ? "bad" : "warn"}>{WINDOWS_LABEL[item.windows]}</Badge>
              <Badge tone={item.state === "approved" ? "good" : "neutral"}>{STATE_LABEL[item.state]}</Badge>
              {item.source === "folder" ? <Badge>From your folder</Badge> : null}
              {item.auto_approved ? <Badge tone="good">Auto-approved</Badge> : null}
            </span>
            {item.summary ? <span className="block break-words">{item.summary}</span> : null}
          </>
        }
      >
        {canReset ? (
          <Button
            size="page"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              if (await run(() => catalogApi.remove(item.catalog_id as string), "Reset. You can install it again.")) await queryClient.invalidateQueries({ queryKey: ["catalog"] });
            }}
          >
            Reset
          </Button>
        ) : null}
        {canInstall ? (
          <Button
            size="page"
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
        ) : null}
      </Row>
      <PaneNote className="break-all font-mono">
        {item.repo}
        {item.path ? ` · ${item.path}` : ""} @ {item.commit_sha.slice(0, 7)}
      </PaneNote>
      {item.unmet.length > 0 ? <PaneNote className="text-warning-text">Missing: {item.unmet.map((need) => (need.hint ? `${need.name} (${need.hint})` : need.name)).join(", ")}</PaneNote> : null}
      {update?.update_available ? <PaneNote>A newer version exists upstream. It arrives with the next app update and must be approved again.</PaneNote> : null}
      {update?.error ? <PaneNote>Could not reach the repository to check for updates.</PaneNote> : null}
      {canReset ? <PaneNote>You rejected this item. Reset lets Install and Sync consider it again.</PaneNote> : null}
    </div>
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
  const uid = useId();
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
    <>
      <PaneHeading>
        Your manifest folder <span className="font-normal">· Add items without waiting for an app update.</span>
      </PaneHeading>
      <PaneCard>
        <PaneNote>
          Put manifest files (.json) in this folder and sync. Every item is checked by machine first (source, license, pinned and old-enough packages, no install scripts, no hidden instructions or secrets). Servers are registered but never started automatically.
        </PaneNote>
        <PaneQuery query={status}>
          {data ? (
            <>
              <Row label="Sync now" description="Check the folder for new or changed manifests.">
                <Button
                  size="page"
                  variant="secondary"
                  disabled={busy || running}
                  onClick={async () => {
                    if (await run(() => autoApproveApi.sync(), "Sync started")) await queryClient.invalidateQueries({ queryKey: ["catalog", "auto-approve"] });
                  }}
                >
                  {running ? "Syncing…" : "Sync now"}
                </Button>
              </Row>
              <Row
                label="Approve verified items automatically"
                description={
                  <>
                    Off by default. Folder: <span className="break-all font-mono">{data.folder}</span>
                    {data.folder_exists ? ` · ${data.items} valid ${data.items === 1 ? "item" : "items"}` : " · the folder does not exist yet"}
                  </>
                }
              >
                <Switch
                  aria-label="Approve verified items automatically"
                  checked={data.enabled}
                  disabled={busy}
                  onCheckedChange={async (enabled) => {
                    if (enabled && !(await confirmAction("Items from your folder that pass every check will be installed without asking you. Tool calls still ask, servers are not started for you, and you can revoke everything with one click.", { title: "Approve verified items automatically?", confirmLabel: "Turn on" }))) return;
                    if (await run(() => autoApproveApi.save({ enabled }), enabled ? "Auto-approve on" : "Auto-approve off")) await queryClient.invalidateQueries({ queryKey: ["catalog", "auto-approve"] });
                  }}
                />
              </Row>
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (await run(() => autoApproveApi.save({ folder: folder.trim() || null }), folder.trim() ? "Folder saved" : "Folder reset")) {
                    setFolder("");
                    await queryClient.invalidateQueries({ queryKey: ["catalog"] });
                  }
                }}
              >
                <FormRow label="Manifest folder" description="Absolute path. Leave empty to use the default." htmlFor={`${uid}-folder`}>
                  <input id={`${uid}-folder`} className={pageInput} value={folder} onChange={(event) => setFolder(event.target.value)} spellCheck={false} />
                </FormRow>
                <PaneBlock className="flex flex-wrap justify-end gap-2">
                  <Button type="submit" size="page" variant="secondary" disabled={busy}>
                    Save folder
                  </Button>
                </PaneBlock>
              </form>
              {data.errors.length > 0 ? (
                <PaneBlock>
                  <ul className="space-y-0.5 text-footnote text-warning-text">
                    {data.errors.map((error) => (
                      <li key={`${error.file}-${error.id}-${error.message}`}>
                        <span className="font-mono">{error.file}</span>
                        {error.id ? ` · ${error.id}` : ""}: {error.message}
                      </li>
                    ))}
                  </ul>
                </PaneBlock>
              ) : null}
              {data.sync.status !== "idle" ? (
                <PaneBlock>
                  <p className="font-semibold">{running ? `Syncing… ${data.sync.done} of ${data.sync.total}` : data.sync.status === "failed" ? "The last sync stopped" : "Last sync"}</p>
                  {data.sync.error ? <p className="mt-1 text-footnote text-warning-text">{data.sync.error}</p> : null}
                  <ul className="mt-1 space-y-0.5 text-footnote text-muted-foreground">
                    {data.sync.results.map((result) => (
                      <li key={`${result.id}-${result.status}`}>
                        <span className="font-mono">{result.id}</span> · {SYNC_LABEL[result.status]}
                        {result.status === "failed" || result.status === "invalid" || result.status === "queued" ? `: ${result.detail}` : ""}
                      </li>
                    ))}
                  </ul>
                </PaneBlock>
              ) : null}
              <Row label="Revoke auto-approved" description="Removes everything approved automatically and not changed by you.">
                <Button
                  size="page"
                  variant="secondary"
                  disabled={busy || running}
                  onClick={async () => {
                    if (!(await confirmAction("Everything that was approved automatically and not changed by you is removed. Items you approved yourself are not touched.", { title: "Revoke auto-approved items?", confirmLabel: "Revoke" }))) return;
                    if (await run(() => autoApproveApi.revoke(), "Auto-approved items revoked")) await refresh();
                  }}
                >
                  Revoke auto-approved
                </Button>
              </Row>
            </>
          ) : null}
        </PaneQuery>
      </PaneCard>
    </>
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
      <PaneHeading>
        Recommended <span className="font-normal">· Skills, servers and plugins checked by the Works team and pinned to an exact version.</span>
      </PaneHeading>
      <PaneCard>
        <PaneNote>Install only queues an item; you still review and approve it before anything runs.</PaneNote>
        <PaneBlock className="flex flex-wrap justify-end gap-2">
          {manifest?.refresh_available ? (
            <Button
              size="page"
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
            size="page"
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
        </PaneBlock>
        <PaneQuery query={recommended}>
          {manifest ? <PaneNote>{manifest.source === "remote" ? `List #${manifest.sequence}, updated from the web and checked against your signing key.` : "List shipped with this version of Works."}</PaneNote> : null}
          {items.length > 0 ? (
            items.map((item) => <RecommendedRow key={item.id} item={item} update={updates[item.id]} highlight={item.id === focus} />)
          ) : (
            <PaneBlock>
              <EmptyState icon={Sparkles}>No recommended items yet.</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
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
    <div>
      <div className="mb-3">
        <SegmentedControl
          label="Catalog sections"
          variant="pane"
          value={view}
          onChange={setView}
          options={[
            { value: "recommended", label: "Recommended" },
            { value: "queued", label: `Queued${queued.data?.length ? ` (${queued.data.length})` : ""}` },
            { value: "installed", label: "Installed" },
          ]}
        />
      </div>
      {view === "recommended" ? <RecommendedView /> : null}
      {view === "queued" ? (
        <>
          <PaneHeading>
            Import from a repository <span className="font-normal">· Nothing is installed until you approve it below.</span>
          </PaneHeading>
          <PaneCard>
            <PaneNote>Works downloads the repository, checks every skill in it, and rates each script by what its code does, not by what its README says.</PaneNote>
            <ImportForm onImported={setLastImport} />
            {lastImport && lastImport.skipped.length > 0 ? (
              <PaneBlock>
                <p className="font-semibold">Skipped ({lastImport.skipped.length})</p>
                <ul className="mt-1 space-y-0.5 text-footnote text-muted-foreground">
                  {lastImport.skipped.map((entry) => (
                    <li key={entry.path}>
                      <span className="font-mono">{entry.path}</span> · {entry.code.replace(/_/g, " ")}
                    </li>
                  ))}
                </ul>
                {lastImport.truncated ? <p className="mt-1 text-footnote text-warning-text">The repository has more than 50 skills; only the first 50 were checked.</p> : null}
              </PaneBlock>
            ) : null}
          </PaneCard>
          <PaneHeading>
            Waiting for review{queued.data?.length ? ` (${queued.data.length})` : ""} <span className="font-normal">· Review the risk, what the scripts do, and the contents, then approve or reject.</span>
          </PaneHeading>
          <PaneCard>
            <PaneQuery query={queued}>
              {queued.data && queued.data.length > 0 ? (
                queued.data.map((item) => <ItemCard key={item.id} item={item} />)
              ) : (
                <PaneBlock>
                  <EmptyState icon={CircleCheck}>Nothing is waiting.</EmptyState>
                </PaneBlock>
              )}
            </PaneQuery>
          </PaneCard>
        </>
      ) : null}
      {view === "installed" ? (
        <>
          <PaneHeading>
            Installed from the catalog{approved.data?.length ? ` (${approved.data.length})` : ""}{" "}
            <span className="font-normal">· Scripts of an installed skill may reach the hosts listed, and only inside the sandbox.</span>
          </PaneHeading>
          <PaneCard>
            <PaneQuery query={approved}>
              {approved.data && approved.data.length > 0 ? (
                approved.data.map((item) => <ItemCard key={item.id} item={item} />)
              ) : (
                <PaneBlock>
                  <EmptyState icon={CircleCheck}>Nothing installed from the catalog yet.</EmptyState>
                </PaneBlock>
              )}
            </PaneQuery>
          </PaneCard>
        </>
      ) : null}
    </div>
  );
}
