import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Cookie } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { BrandLogo } from "@/components/provider-logo";
import { CookieSourceCard } from "./cookie-source-card";
import type { CookieImportResult, CookiePickResult } from "@/lib/api";

/** Menu ⋯ memicu alur yang sama dengan tombol di halaman tab baru. */
export const COOKIE_IMPORT_EVENT = "works:import-cookies";

type Preview = Extract<CookiePickResult, { status: "preview" }>;
const REJECTED: Record<string, string> = {
  "too-large": "This file is larger than 5 MB, so it was not read.",
  empty: "No usable cookies were found in this file. Expired, local, and invalid cookies are skipped.",
  format: "This file is not a cookies.txt or JSON cookie export.",
  unreadable: "Could not read this file.",
};
const FILE_WARNING = "The cookie file is plain text and holds login keys. Delete it now, and empty the Recycle Bin.";

/**
 * Pratinjau impor cookie (34.14, ADR §3.1): hanya domain + jumlah, TANPA nilai. Tidak ada domain terpilih secara default dan tidak ada "pilih semua".
 * Cookie dari domain yang tidak dicentang tidak pernah ditulis.
 */
function PreviewCard({ preview, onCancel, onDone, onFailed }: { preview: Preview; onCancel: () => void; onDone: (r: CookieImportResult) => void; onFailed: () => void }) {
  const api = window.works?.desktop?.cookies;
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const toggle = (domain: string, on: boolean) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(domain);
      else next.delete(domain);
      return next;
    });
  const count = preview.domains.filter((d) => chosen.has(d.domain)).reduce((sum, d) => sum + d.count, 0);
  const submit = async () => {
    if (!api) return;
    setBusy(true);
    try {
      onDone(await api.commit({ token: preview.token, domains: [...chosen] }));
    } catch {
      onFailed();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div data-cookie-preview="" className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <p className="text-footnote text-muted-foreground">
        {preview.browser ? (
          <span data-cookie-preview-profile="" className="inline-flex items-center gap-1.5 align-middle">
            <BrandLogo name={preview.browser} size="sm" />
            <span className="font-semibold text-foreground">{preview.browser}</span> · {preview.profile}
          </span>
        ) : (
          <>
            <span className="font-semibold text-foreground">{preview.fileName}</span> · {Math.max(1, Math.round(preview.size / 1024))} KB
          </>
        )}{" "}
        · {preview.total} {preview.total === 1 ? "cookie" : "cookies"} in {preview.domains.length} {preview.domains.length === 1 ? "site" : "sites"}
      </p>
      <p role="note" data-cookie-warning="" className="rounded-control bg-status-warning-bg px-2.5 py-2 text-footnote text-status-warning-text">
        Cookies are login keys. No site is selected by default: pick only the sites you trust. Cookie values are never shown, logged, or sent to any model.
      </p>
      <div className="flex flex-col rounded-md border border-border" role="group" aria-label="Sites to import">
        <p className="px-2 py-1.5 text-micro text-muted-foreground">{preview.browser ? "Sites in this profile" : "Sites in this file"}</p>
        {preview.domains.map((d) => (
          <div key={d.domain} data-cookie-domain={d.domain} className="flex items-center gap-2 border-t border-border px-2 py-1">
            <Checkbox compact checked={chosen.has(d.domain)} onChange={(on) => toggle(d.domain, on)} label={<span className="truncate text-footnote">{d.domain}</span>} />
            <span className="ml-auto shrink-0 text-footnote text-muted-foreground">{d.count} {d.count === 1 ? "cookie" : "cookies"}</span>
          </div>
        ))}
      </div>
      {preview.skipped > 0 ? <p className="text-footnote text-muted-foreground">{preview.skipped} skipped: expired, local, or invalid. Imported cookies stay in the Works Browser, not in separate tabs that Works controls.{preview.browser ? " The temporary copy was already deleted." : ""}</p> : null}
      {preview.truncated ? <p className="text-footnote text-muted-foreground">Only the first 5,000 cookies are read.</p> : null}
      {preview.domainsTruncated ? <p className="text-footnote text-muted-foreground">Only the first 200 sites are listed.</p> : null}
      <div className="flex justify-end gap-2">
        <Button size={24} variant="secondary" data-cookie-cancel="" onClick={onCancel}>Cancel</Button>
        <Button size={24} variant="primary" data-cookie-commit="" disabled={busy || count === 0} onClick={() => void submit()}>
          {count === 0 ? "Select sites to import" : `Import ${count} ${count === 1 ? "cookie" : "cookies"} from ${chosen.size} ${chosen.size === 1 ? "site" : "sites"}`}
        </Button>
      </div>
    </div>
  );
}

/** Impor cookie dari berkas ekspor di halaman tab baru (34.14). Tidak tampil bila bridge desktop tidak ada. */
export function CookiesSection() {
  const api = window.works?.desktop?.cookies;
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ["browser-cookie-import"], queryFn: () => (api ? api.status() : Promise.resolve({ count: 0 })), staleTime: 0 });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [result, setResult] = useState<(CookieImportResult & { fromProfile?: boolean }) | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["browser-cookie-import"] });
  const start = () => {
    if (!api) return;
    setMessage(null);
    setResult(null);
    setChoosing(true);
  };
  const pick = async () => {
    if (!api) return;
    setChoosing(false);
    try {
      const picked = await api.pick();
      if (picked.status === "preview") setPreview(picked);
      else if (picked.status === "rejected") setMessage({ tone: "error", text: REJECTED[picked.reason] ?? REJECTED.unreadable });
    } catch {
      setMessage({ tone: "error", text: REJECTED.unreadable });
    }
  };
  const pickRef = useRef(start);
  pickRef.current = start;
  useEffect(() => {
    const onEvent = () => void pickRef.current();
    window.addEventListener(COOKIE_IMPORT_EVENT, onEvent);
    return () => window.removeEventListener(COOKIE_IMPORT_EVENT, onEvent);
  }, []);
  if (!api) return null;
  const cancel = () => {
    setPreview(null);
    setChoosing(false);
    void api.cancel();
  };
  const remove = async () => {
    try {
      await api.remove();
      setResult(null);
      setMessage({ tone: "ok", text: "Imported cookies deleted." });
      refresh();
    } catch {
      setMessage({ tone: "error", text: "Could not delete imported cookies." });
    }
  };
  const hasImported = (status.data?.count ?? 0) > 0;
  return (
    <section data-cookies="" className="flex flex-col gap-2">
      <h2 className="px-2 text-micro font-semibold uppercase tracking-[0.05em] text-muted-foreground">{preview || choosing ? "Import cookies" : "Cookies"}</h2>
      {choosing ? (
        <CookieSourceCard onFile={() => void pick()} onPreview={(p) => (setChoosing(false), setPreview(p))} onClose={() => setChoosing(false)} />
      ) : preview ? (
        <PreviewCard
          preview={preview}
          onCancel={cancel}
          onDone={(r) => (setResult({ ...r, fromProfile: Boolean(preview.browser) }), setPreview(null), setMessage(null), refresh())}
          onFailed={() => (setPreview(null), setMessage({ tone: "error", text: "Could not import the cookies. Nothing was imported." }))}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2 px-2">
          <Button size={24} variant="secondary" data-cookie-import="" onClick={start}>
            <Cookie className="icon-sm" aria-hidden="true" />
            Import cookies
          </Button>
          {hasImported ? <Button size={24} variant="secondary" data-cookie-delete="" onClick={() => void remove()}>Delete imported data</Button> : null}
        </div>
      )}
      {result ? (
        <>
          <p role="status" data-cookie-result="" className="rounded-control bg-status-success-bg px-2.5 py-2 text-footnote text-status-success-text">
            Imported {result.imported} {result.imported === 1 ? "cookie" : "cookies"} from {result.domains} {result.domains === 1 ? "site" : "sites"}, skipped {result.skipped}, failed {result.failed}.
          </p>
          {result.fromProfile ? null : <p role="note" data-cookie-file-warning="" className="rounded-control bg-status-warning-bg px-2.5 py-2 text-footnote text-status-warning-text">{FILE_WARNING}</p>}
        </>
      ) : null}
      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} data-cookie-message="" className={message.tone === "error" ? "px-2 text-footnote text-destructive-text" : "px-2 text-footnote text-status-success-text"}>
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
