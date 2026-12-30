import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { BrandLogo } from "@/components/provider-logo";
import { Badge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { describeError } from "@/lib/describe-error";
import { recommendedApi, type RecommendedItem } from "@/lib/knowledge-api";
import { mcpApi } from "@/lib/settings-api";

/** Isi tetap "Popular MCPs" (38.3, keputusan pemilik 2026-12-30): id katalog, nama tampil, pembuat. `brand` = kunci logo yang sumbernya tercatat; tanpa itu monogram. */
const POPULAR = [
  { id: "github", name: "GitHub", by: "GitHub", brand: "github" },
  { id: "google-workspace", name: "Google Workspace", by: "taylorwilsdon", brand: "google" },
  { id: "ref-context7", name: "Context7", by: "Upstash" },
  { id: "ref-fetch", name: "Fetch", by: "Model Context Protocol" },
  { id: "ref-git", name: "Git", by: "Model Context Protocol", brand: "git" },
];
type Popular = (typeof POPULAR)[number];

/** Set up = alur yang sama dengan Install di daftar katalog (antre), lalu cek OSV, lalu halaman tinjau. Persetujuan tetap di halaman tinjau. */
function PopularCard({ entry, item }: { entry: Popular; item: RecommendedItem }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState("");
  const review = (id: string) => void navigate({ to: "/skills-tools/review/$kind/$name", params: { kind: "catalog", name: id } });

  const setUp = async () => {
    setChecking(true);
    setFailure("");
    try {
      const { queued } = await recommendedApi.install(item.id);
      // Cek yang tidak terjangkau = "Not checked" (K-13); server menilai lagi saat disetujui.
      const advisory = await mcpApi.advisory(item.id).catch(() => null);
      if (advisory?.status === "malware") {
        setFailure("This package version is reported as malware, so it cannot be installed.");
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      review((queued as { id: string }[])[0]!.id);
    } catch (error) {
      setFailure(describeError(error).title);
    } finally {
      setChecking(false);
    }
  };

  return (
    <li className="flex">
      <article aria-label={entry.name} className="flex min-w-0 flex-1 flex-col gap-2 rounded-card border border-border bg-grouped-card p-3">
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-md border border-border text-footnote font-semibold text-muted-foreground">
            <BrandLogo name={entry.brand ?? ""} className="size-5" fallback={entry.name.slice(0, 2).toUpperCase()} />
          </span>
          <h3 className="min-w-0 break-words text-callout font-semibold text-foreground">{entry.name}</h3>
        </div>
        {item.summary ? <p className="line-clamp-2 break-words text-footnote text-muted-foreground">{item.summary}</p> : null}
        {failure ? (
          <p role="alert" className="break-words text-footnote text-destructive-text">
            {failure}
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 break-words text-footnote text-muted-foreground">By {entry.by}</span>
          {checking ? (
            <span role="status" className="ml-auto inline-flex min-h-7 items-center gap-1.5 text-footnote text-muted-foreground">
              <Loader2 className="icon-sm animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Checking…
            </span>
          ) : item.state === "approved" ? (
            <span className="ml-auto inline-flex items-center gap-1.5">
              <Badge tone="good">Installed</Badge>
              <Button size={28} variant="secondary" aria-label={`Manage ${entry.name}`} onClick={() => void navigate({ to: "/settings", search: { section: "access" } })}>
                Manage
              </Button>
            </span>
          ) : item.state === "queued" && item.catalog_id && !failure ? (
            <Button size={28} variant="secondary" className="ml-auto" aria-label={`Review ${entry.name}`} onClick={() => review(item.catalog_id as string)}>
              Review
            </Button>
          ) : (
            <Button size={28} variant="secondary" className="ml-auto" aria-label={`Set up ${entry.name}`} onClick={() => void setUp()}>
              {failure ? "Try again" : "Set up"}
            </Button>
          )}
        </div>
      </article>
    </li>
  );
}

export function PopularMcps({ items }: { items: RecommendedItem[] }) {
  const shown = POPULAR.flatMap((entry) => {
    const item = items.find((candidate) => candidate.id === entry.id && candidate.kind === "mcp");
    return item && item.installable && item.windows !== "unsupported" ? [{ entry, item }] : [];
  });
  if (!shown.length) return null;
  return (
    <section aria-label="Popular MCPs" className="@container mb-6 flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-headline font-semibold leading-[1.35] text-foreground">Popular MCPs</h2>
        <p className="text-footnote leading-[1.35] text-muted-foreground">Hand-picked MCP servers with a simple setup.</p>
      </div>
      <ul className="grid grid-cols-1 gap-3 @xl:md:grid-cols-3">
        {shown.map(({ entry, item }) => (
          <PopularCard key={entry.id} entry={entry} item={item} />
        ))}
      </ul>
    </section>
  );
}
