import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { CircleCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { catalogApi, type CatalogImport, type CatalogItem } from "@/lib/knowledge-api";
import { RISK, catalogApprovalText } from "@/lib/catalog";
import { confirmAction } from "@/lib/confirm";

function ItemCard({ item }: { item: CatalogItem }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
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
        <span className="font-medium">{item.name}</span>
        <Badge tone={risk.tone}>{risk.label}</Badge>
        {item.has_scripts ? <Badge>{item.runtimes.join(", ") || "scripts"}</Badge> : <Badge>Instructions only</Badge>}
        {item.license ? <Badge>{item.license}</Badge> : null}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{item.summary}</p>
      {item.url ? (
        <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
          {item.url}
          {item.subdir && item.subdir !== "." ? ` · ${item.subdir}` : ""}
          {item.commit_sha ? ` @ ${item.commit_sha.slice(0, 7)}` : ""}
        </p>
      ) : null}
      {item.api_hosts.length > 0 ? <p className="mt-1 text-xs text-muted-foreground">Talks to: {item.api_hosts.join(", ")}</p> : null}
      {item.env_names.length > 0 ? <p className="mt-1 text-xs text-muted-foreground">Reads: {item.env_names.join(", ")}</p> : null}
      {item.warnings?.map((warning) => (
        <p key={warning} className="mt-1 text-xs text-warning-text">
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
            disabled={busy || !open || !detail.data}
            title={open ? undefined : "Review the contents first"}
            onClick={async () => {
              if (!detail.data) return;
              if (!(await confirmAction(catalogApprovalText(item, detail.data.installed_revision), { title: "Approve skill?", confirmLabel: "Approve" }))) return;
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
                {detail.data.installed_revision !== null ? <p className="text-sm text-warning-text">A version is already installed (revision {detail.data.installed_revision}); approving replaces it.</p> : null}
                {detail.data.findings.length > 0 ? (
                  <>
                    <p className="text-sm font-medium">What the scripts do</p>
                    <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                      {detail.data.findings.map((finding) => (
                        <li key={`${finding.category}-${finding.file}-${finding.line}`}>
                          <span className="font-mono">{finding.file}{finding.line ? `:${finding.line}` : ""}</span> · {finding.category.replace(/_/g, " ")}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <p className="mt-2 text-sm font-medium">SKILL.md</p>
                <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md bg-secondary/50 p-2 text-xs">{detail.data.content ?? "(empty)"}</pre>
                <p className="mt-2 text-xs text-muted-foreground">Files: {detail.data.files.map((file) => `${file.path} (${file.size} B)`).join(", ") || "none"}</p>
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
  const { busy, run } = useAction();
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
          toast.success(`${result.queued.length} skill${result.queued.length === 1 ? "" : "s"} queued for review. Nothing is active yet.`);
          onImported(result);
          setUrl("");
          await queryClient.invalidateQueries({ queryKey: ["catalog"] });
        }
      }}
    >
      <Field label="Repository URL" hint="https:// only. Up to 50 skills per repository and 10 imports per day.">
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

export function CatalogTab() {
  const queued = useQuery({ queryKey: ["catalog", "queued"], queryFn: () => catalogApi.list("queued") });
  const approved = useQuery({ queryKey: ["catalog", "approved"], queryFn: () => catalogApi.list("approved") });
  const [lastImport, setLastImport] = useState<CatalogImport | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <Card title="Import from a repository" description="Works downloads the repository, checks every skill in it, and rates each script by what its code does, not by what its README says. Nothing is installed until you approve it below.">
        <ImportForm onImported={setLastImport} />
        {lastImport && lastImport.skipped.length > 0 ? (
          <div className="mt-3 rounded-lg border border-border p-2 text-xs">
            <p className="font-medium">Skipped ({lastImport.skipped.length})</p>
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
      {approved.data && approved.data.length > 0 ? (
        <Card title={`Approved from the catalog (${approved.data.length})`} description="Skills you installed from here. Scripts of an approved skill may reach the hosts listed, and only inside the sandbox.">
          <ul className="divide-y divide-border">{approved.data.map((item) => <ItemCard key={item.id} item={item} />)}</ul>
        </Card>
      ) : null}
    </div>
  );
}
