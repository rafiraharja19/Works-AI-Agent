import { Fragment, useId, useState } from "react";
import { CodeView } from "@/components/code-view";
import { BrandLogo } from "@/components/provider-logo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { IconButton } from "@/components/icon-button";
import { PopularMcps } from "@/components/knowledge/popular-mcps";
import { catalogRowOf, useApprovedItems, useRemoveFromCatalog } from "@/components/knowledge/skills-tools-data";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, QueryState, Row, pageInput, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { Switch } from "@/components/ui/switch";
import { ChevronRight, Sparkles } from "lucide-react";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { PathPicker } from "@/components/ui/path-picker";
import { UnstyledButton } from "@/components/ui/unstyled";
import { EmptyState } from "@/components/ui/empty-state";
import { autoApproveApi, catalogApi, recommendedApi, skillsApi, type CatalogImport, type CatalogItem, type RecommendedItem, type SyncResult, type UpdateCheck } from "@/lib/knowledge-api";
import { RISK, catalogApprovalText } from "@/lib/catalog";
import { confirmAction } from "@/lib/confirm";

export function ItemCard({ item, onDone }: { item: CatalogItem; onDone?: () => unknown }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const detail = useQuery({ queryKey: ["catalog-item", item.id], queryFn: () => catalogApi.detail(item.id) });
  const refresh = async () => {
    await onDone?.();
    await queryClient.invalidateQueries({ queryKey: ["catalog"] });
    await queryClient.invalidateQueries({ queryKey: ["skills"] });
  };
  const risk = RISK[item.risk];

  return (
    <>
      <Row
        label={
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <BrandLogo name={item.name} />
            {item.name}
          </span>
        }
        description={
          <>
            <span className="mb-0.5 flex flex-wrap items-center gap-2">
              <Badge>Skill</Badge>
              <span>
                From the catalog · {risk.label} · {item.has_scripts ? item.runtimes.join(", ") || "scripts" : "instructions only"}
                {item.license ? ` · ${item.license}` : ""}
              </span>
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
      <PaneBlock className="flex flex-wrap justify-end gap-2">
        <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => catalogApi.reject(item.id), "Item rejected")) && (await refresh())}>
          Reject
        </Button>
        <Button variant="secondary"
          size={28}
          disabled={busy || !detail.data || Boolean(detail.data.install_problem)}
          onClick={async () => {
            if (!detail.data) return;
            if (!(await confirmAction(catalogApprovalText(item, detail.data.will_install_as ? null : detail.data.installed_revision, detail.data.will_install_as), { title: "Approve skill?", confirmLabel: "Approve" }))) return;
            if (await run(() => catalogApi.approve(item.id), "Skill approved")) await refresh();
          }}
        >
          Approve
        </Button>
      </PaneBlock>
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
        <Button type="submit" size={28} variant="secondary" disabled={busy || !url.trim()}>
          Scan repository
        </Button>
      </PaneBlock>
    </form>
  );
}

const STATE_LABEL: Record<RecommendedItem["state"], string> = { available: "Not installed", queued: "Waiting for review", approved: "Installed", rejected: "Rejected", new: "Changed, review again" };
const WINDOWS_LABEL: Record<RecommendedItem["windows"], string> = { ok: "Works on Windows", needs_bins: "Needs extra programs", unsupported: "Not for Windows" };
const KIND_LABEL: Record<RecommendedItem["kind"], string> = { skill: "Skill", mcp: "Connector", plugin: "Plugin" };

/** Hasil "Check for updates" dipakai bersama daftar dan halaman butir. */
function useUpdates() {
  return useQuery<Record<string, UpdateCheck>>({ queryKey: ["catalog-updates"], queryFn: () => ({}), enabled: false, gcTime: Infinity }).data ?? {};
}

/** Install (antre) dan Reset untuk satu butir rekomendasi. */
function ItemActions({ item, primary = false }: { item: RecommendedItem; primary?: boolean }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const reload = () => queryClient.invalidateQueries({ queryKey: ["catalog"] });
  return (
    <>
      {item.state === "rejected" && item.catalog_id ? (
        <Button size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => catalogApi.remove(item.catalog_id as string), "Reset. You can install it again.")) && (await reload())}>
          Reset
        </Button>
      ) : null}
      {item.installable && item.state === "available" && item.windows !== "unsupported" ? (
        <Button size={28} variant={primary ? "primary" : "secondary"} disabled={busy} onClick={async () => (await run(() => recommendedApi.install(item.id), "Queued for review. Nothing is active yet.")) && (await reload())}>
          Install
        </Button>
      ) : null}
    </>
  );
}

function RecommendedRow({ item }: { item: RecommendedItem }) {
  const navigate = useNavigate();
  const open = () => void navigate({ to: "/skills-tools/catalog/$item", params: { item: item.id } });
  return (
    <Row
      icon={<BrandLogo name={item.id} />}
      label={
        <UnstyledButton type="button" onClick={open} className="cursor-pointer text-left">
          <span className="break-all font-semibold">{item.id}</span> <span className="text-footnote font-normal text-muted-foreground">{KIND_LABEL[item.kind]}</span>
        </UnstyledButton>
      }
      description={item.summary ? <span className="line-clamp-2 break-words">{item.summary}</span> : undefined}
    >
      {item.state !== "available" ? <Badge tone={item.state === "approved" ? "good" : "neutral"}>{STATE_LABEL[item.state]}</Badge> : null}
      <ItemActions item={item} />
      <IconButton label={`Details for ${item.id}`} size={28} onClick={open}>
        <ChevronRight aria-hidden="true" />
      </IconButton>
    </Row>
  );
}

/** Apa yang diberikan butir katalog yang sudah disetujui; dipakai rincian skill dan halaman butir. */
export function FromCatalogCard({ item }: { item: CatalogItem }) {
  const facts: [string, string][] = [
    ["Risk", RISK[item.risk].label],
    ["What the code does", item.summary],
    ["Runs", item.has_scripts ? item.runtimes.join(", ") || "scripts" : "Instructions only"],
    ["License", item.license ?? "Unknown"],
    ["Source", item.url ? `${item.url}${item.subdir && item.subdir !== "." ? ` · ${item.subdir}` : ""}${item.commit_sha ? ` @ ${item.commit_sha.slice(0, 7)}` : ""}` : item.source],
    ["Talks to", item.api_hosts.length ? `${item.api_hosts.join(", ")} (only inside the sandbox)` : "Nothing"],
    ["Reads", item.env_names.join(", ") || "Nothing"],
    ["Approval", item.auto_approved ? "Auto-approved" : "Approved by you"],
    ...(item.install_as ? [["Name in the catalog", item.name] as [string, string]] : []),
  ];
  return (
    <PaneCard title="From the catalog">
      <PaneBlock>
        <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-3 gap-y-1">
          {facts.map(([term, value]) => (
            <Fragment key={term}>
              <dt className="text-muted-foreground">{term}</dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </Fragment>
          ))}
        </dl>
      </PaneBlock>
      {item.warnings?.map((warning) => (
        <PaneNote key={warning} className="text-warning-text">
          {warning}
        </PaneNote>
      ))}
    </PaneCard>
  );
}

/** Halaman satu butir Catalog. */
export function CatalogItemDetail({ id }: { id: string }) {
  const navigate = useNavigate();
  const recommended = useQuery({ queryKey: ["catalog", "recommended"], queryFn: recommendedApi.list });
  const approved = useApprovedItems();
  const updates = useUpdates();
  const { busy, remove } = useRemoveFromCatalog();
  const item = recommended.data?.items.find((entry) => entry.id === id);
  const back = () => void navigate({ to: "/skills-tools/catalog" });

  if (!item) {
    return (
      <PaneCard>
        <PaneQuery query={recommended}>
          <PaneBlock className="flex flex-wrap items-center justify-between gap-2">
            <span>Not in the catalog.</span>
            <Button size={28} variant="secondary" onClick={back}>
              Back to Catalog
            </Button>
          </PaneBlock>
        </PaneQuery>
      </PaneCard>
    );
  }
  const update = updates[item.id];
  const row = item.state === "approved" ? approved.data?.find((entry) => entry.id === item.catalog_id) : undefined;
  return (
    <>
      <PaneCard title={item.id} icon={<BrandLogo name={item.id} />}>
        {item.summary ? <PaneNote className="break-words">{item.summary}</PaneNote> : null}
        <PaneBlock className="flex flex-wrap items-center gap-2">
          <Badge>{KIND_LABEL[item.kind]}</Badge>
          <Badge>{`Tier ${item.tier}`}</Badge>
          <Badge>{item.license}</Badge>
          <Badge tone={item.windows === "ok" ? "good" : item.windows === "unsupported" ? "bad" : "warn"}>{WINDOWS_LABEL[item.windows]}</Badge>
          <Badge tone={item.state === "approved" ? "good" : "neutral"}>{STATE_LABEL[item.state]}</Badge>
          {item.source === "folder" ? <Badge>From your folder</Badge> : null}
          {item.auto_approved ? <Badge tone="good">Auto-approved</Badge> : null}
        </PaneBlock>
        <PaneBlock className="flex flex-wrap justify-end gap-2 empty:hidden">
          <ItemActions item={item} primary />
          {item.state === "queued" && item.catalog_id ? (
            <Button
              size={28}
              variant="secondary"
              onClick={() =>
                // Plugin ditinjau lewat usulan plugin di kotak Waiting, bukan lewat baris katalognya.
                void (item.kind === "plugin" ? navigate({ to: "/skills-tools", search: { section: "waiting" } }) : navigate({ to: "/skills-tools/review/$kind/$name", params: { kind: "catalog", name: item.catalog_id as string } }))
              }
            >
              Review
            </Button>
          ) : null}
        </PaneBlock>
      </PaneCard>
      <PaneCard title="Source">
        <PaneNote className="break-all font-mono">
          {item.repo}
          {item.path ? ` · ${item.path}` : ""} @ {item.commit_sha.slice(0, 7)}
        </PaneNote>
        {item.unmet.length > 0 ? <PaneNote className="text-warning-text">Missing: {item.unmet.map((need) => (need.hint ? `${need.name} (${need.hint})` : need.name)).join(", ")}</PaneNote> : null}
        {update?.update_available ? <PaneNote>A newer version exists upstream. It arrives with the next app update and must be approved again.</PaneNote> : null}
        {update?.error ? <PaneNote>Could not reach the repository to check for updates.</PaneNote> : null}
        {item.state === "rejected" && item.catalog_id ? <PaneNote>You rejected this item. Reset lets Install and Sync consider it again.</PaneNote> : null}
      </PaneCard>
      {row ? (
        <>
          <FromCatalogCard item={row} />
          <PaneCard>
            <Row label="Remove from catalog" description="What is installed stays; the catalog forgets it.">
              <Button size={28} variant="destructive" disabled={busy} onClick={() => void remove(row.id)}>
                Remove from catalog
              </Button>
            </Row>
          </PaneCard>
        </>
      ) : null}
    </>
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
      <PaneCard title="Your manifest folder" note="Add items without waiting for an app update.">
        <PaneNote>
          Put manifest files (.json) in this folder and sync. Every item is checked by machine first (source, license, pinned and old-enough packages, no install scripts, no hidden instructions or secrets). Servers are registered but never started automatically.
        </PaneNote>
        <PaneQuery query={status}>
          {data ? (
            <>
              <Row label="Folder sync" description="Check the folder for new or changed manifests.">
                <Button
                  size={28}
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
                label="Automatic approval"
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
              <FormRow label="Your own catalog folder" description="Absolute path. Leave empty to use the default." htmlFor={`${uid}-folder`}>
                <PathPicker
                  id={`${uid}-folder`}
                  value={folder}
                  onChange={setFolder}
                  onCommit={async (path) => {
                    // Simpan otomatis (L3.13b): setelah Browse, atau saat isian kehilangan fokus/Enter.
                    if (await run(() => autoApproveApi.save({ folder: path.trim() || null }), path.trim() ? "Folder saved" : "Folder reset")) await queryClient.invalidateQueries({ queryKey: ["catalog"] });
                  }}
                />
              </FormRow>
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
              <Row label="Auto-approved items" description="Revoke removes everything approved automatically and not changed by you.">
                <Button
                  size={28}
                  variant="destructive"
                  disabled={busy || running}
                  onClick={async () => {
                    if (!(await confirmAction("Everything that was approved automatically and not changed by you is removed. Items you approved yourself are not touched.", { title: "Revoke auto-approved items?", confirmLabel: "Revoke" }))) return;
                    if (await run(() => autoApproveApi.revoke(), "Auto-approved items revoked")) await refresh();
                  }}
                >
                  Revoke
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
  const queryClient = useQueryClient();
  const all = recommended.data?.items ?? [];
  const manifest = recommended.data?.manifest;
  // Baris ringkas (L4.8): cari + filter jenis/status/Windows/sumber; 30 baris pertama, "Show more" menambah 30.
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const [state, setState] = useState("all");
  const [windows, setWindows] = useState("all");
  const [source, setSource] = useState("all");
  const [limit, setLimit] = useState(30);
  const needle = search.trim().toLowerCase();
  const items = all.filter(
    (item) =>
      (kind === "all" || item.kind === kind) &&
      (state === "all" || item.state === state) &&
      (windows === "all" || item.windows === windows) &&
      (source === "all" || (item.source ?? "bundled") === source) &&
      (!needle || `${item.id} ${item.summary ?? ""} ${item.repo} ${item.license}`.toLowerCase().includes(needle)),
  );
  const shown = items.slice(0, limit);
  const filtering = needle !== "" || kind !== "all" || state !== "all" || windows !== "all" || source !== "all";
  const clear = () => {
    setSearch("");
    setKind("all");
    setState("all");
    setWindows("all");
    setSource("all");
  };
  const origin = !manifest ? "" : manifest.source === "remote" ? ` List #${manifest.sequence}, updated from the web and checked against your signing key.` : " List shipped with this version of Works.";

  return (
    <>
      {all.length > 0 ? (
        <ListToolbar
          query={search}
          onQueryChange={(next) => {
            setSearch(next);
            setLimit(30);
          }}
          searchLabel="Search the catalog"
          filter={{
            label: "Filter",
            groups: [
              { label: "Kind", value: kind, all: "all", onChange: setKind, options: [{ value: "all", label: "All" }, { value: "skill", label: "Skills" }, { value: "mcp", label: "Connectors" }, { value: "plugin", label: "Plugins" }] },
              { label: "Status", value: state, all: "all", onChange: setState, options: [{ value: "all", label: "All" }, ...Object.entries(STATE_LABEL).map(([value, label]) => ({ value, label }))] },
              { label: "Windows", value: windows, all: "all", onChange: setWindows, options: [{ value: "all", label: "All" }, ...Object.entries(WINDOWS_LABEL).map(([value, label]) => ({ value, label }))] },
              { label: "Source", value: source, all: "all", onChange: setSource, options: [{ value: "all", label: "All" }, { value: "bundled", label: "Bundled" }, { value: "folder", label: "From your folder" }] },
            ],
          }}
          count={`${filtering ? items.length : all.length} of ${all.length}`}
        />
      ) : null}
      {filtering ? null : <PopularMcps items={all} />}
      <PaneCard
        title="Recommended"
        note={`Install only queues an item; you still review and approve it before anything runs.${origin}`}
        actions={
          <Button
            size={28}
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              let found: UpdateCheck[] = [];
              const ok = await run(async () => {
                if (manifest?.refresh_available) await recommendedApi.refresh();
                found = await recommendedApi.checkUpdates();
              }, "Checked for updates");
              if (ok) {
                queryClient.setQueryData(["catalog-updates"], Object.fromEntries(found.map((entry) => [entry.id, entry])));
                await queryClient.invalidateQueries({ queryKey: ["catalog", "recommended"] });
              }
            }}
          >
            Check for updates
          </Button>
        }
      >
        <PaneQuery query={recommended}>
          {shown.length > 0 ? (
            <>
              {shown.map((item) => (
                <RecommendedRow key={item.id} item={item} />
              ))}
              {shown.length < items.length ? (
                <PaneBlock className="flex justify-end">
                  <Button size={28} variant="secondary" onClick={() => setLimit(limit + 30)}>
                    Show more ({shown.length} of {items.length})
                  </Button>
                </PaneBlock>
              ) : null}
            </>
          ) : (
            <PaneBlock>
              <EmptyState
                icon={Sparkles}
                action={
                  all.length > 0 ? (
                    <Button size={28} variant="secondary" onClick={clear}>
                      Clear filters
                    </Button>
                  ) : undefined
                }
              >
                {all.length > 0 ? "Nothing matches." : "No recommended items yet."}
              </EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
    </>
  );
}

/** Butir disetujui yang tidak punya halaman (skill-nya sudah dihapus, atau tidak ada di daftar rekomendasi): satu-satunya tempat melupakannya. */
function LeftInCatalogCard() {
  const approved = useApprovedItems();
  const skills = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list });
  const recommended = useQuery({ queryKey: ["catalog", "recommended"], queryFn: recommendedApi.list });
  const { busy, remove } = useRemoveFromCatalog();
  if (!approved.data || !skills.data || !recommended.data) return null;
  const listed = new Set(recommended.data.items.map((item) => item.catalog_id));
  const installed = new Set(skills.data.map((skill) => catalogRowOf(approved.data, skill)?.id));
  const left = approved.data.filter((row) => !listed.has(row.id) && !installed.has(row.id));
  if (!left.length) return null;
  return (
    <PaneCard title="Left in the catalog" note="Approved items with no page of their own. Removing one lets it be imported again; nothing installed is deleted.">
      {left.map((row) => (
        <Row key={row.id} icon={<BrandLogo name={row.name} />} label={<span className="break-all">{row.name}</span>} description={<span className="break-all">{row.url ? `${KIND_LABEL[row.kind]} · ${row.url}` : KIND_LABEL[row.kind]}</span>}>
          <Button size={28} variant="secondary" aria-label={`Remove ${row.name} from catalog`} disabled={busy} onClick={() => void remove(row.id)}>
            Remove from catalog
          </Button>
        </Row>
      ))}
    </PaneCard>
  );
}

/** Isi halaman Catalog (daftar rekomendasi) dan Catalog sources (folder manifest + impor repositori). */
export function CatalogTab({ view }: { view: "catalog" | "sources" }) {
  const [lastImport, setLastImport] = useState<CatalogImport | null>(null);

  // Tanpa bungkus: kartu "Catalog sources" di halaman harus bersaudara dengan kartu daftar agar mendapat jarak.
  if (view === "catalog") return <RecommendedView />;
  return (
    <div>
      <AutoApproveCard />
      <PaneCard title="Import from a repository" note="Nothing is installed until you approve it.">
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
      <LeftInCatalogCard />
    </div>
  );
}
