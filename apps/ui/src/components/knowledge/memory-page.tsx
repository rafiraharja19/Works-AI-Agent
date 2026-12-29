import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Brain, Plus } from "lucide-react";
import { AppToolbar } from "@/components/app-toolbar";
import { PaneCard, Row } from "@/components/kit";
import { allMemories, KINDS } from "@/components/knowledge/memory-data";
import { MemoryRow } from "@/components/knowledge/memory-row";
import { MemorySuggestions } from "@/components/knowledge/memory-suggestions";
import { PageShell } from "@/components/page-shell";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { Trail } from "@/components/trail";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { memoryApi, type MemoryKind } from "@/lib/knowledge-api";

const LIMIT = 5;

type View = { draft: string; kind: MemoryKind | ""; all: boolean; scrollTop: number };
// N-9: keadaan daftar bertahan selama aplikasi terbuka, per QueryClient supaya tes tidak saling mewarisi.
const views = new WeakMap<QueryClient, View>();

export function MemoryPage({ section }: { section?: "suggested" }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [view] = useState<View>(() => views.get(queryClient) ?? { draft: "", kind: "", all: false, scrollTop: 0 });
  const [draft, setDraft] = useState(view.draft);
  const [query, setQuery] = useState(view.draft.trim());
  const [kind, setKind] = useState(view.kind);
  const [all, setAll] = useState(view.all);
  const scroller = useRef<HTMLDivElement>(null);
  const restored = useRef(false);

  useEffect(() => {
    views.set(queryClient, Object.assign(view, { draft, kind, all }));
  }, [queryClient, view, draft, kind, all]);
  // Cari saat mengetik (KT-17): jeda singkat supaya tiap ketukan tidak menjadi satu permintaan.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(draft.trim()), 250);
    return () => clearTimeout(timer);
  }, [draft]);

  const list = useQuery({ queryKey: ["memories"], queryFn: allMemories });
  const found = useQuery({ queryKey: ["memories-search", query], queryFn: () => memoryApi.search(query), enabled: Boolean(query) });
  const active = query ? found : list;
  // Hasil cari tidak membawa semat, profil, atau jumlah versi: ambil baris yang sama dari daftar.
  const matches = found.data?.map((hit) => list.data?.find((memory) => memory.id === hit.id) ?? hit);
  const items = (query ? matches : list.data)?.filter((memory) => !kind || memory.kind === kind);
  const total = list.data?.length ?? 0;
  const shown = query || all ? items : items?.slice(0, LIMIT);

  useLayoutEffect(() => {
    if (restored.current || !list.data || !scroller.current) return;
    restored.current = true;
    if (section !== "suggested") scroller.current.scrollTop = view.scrollTop;
  }, [list.data, section, view]);

  return (
    <>
      <AppToolbar
        title="Memory"
        trail={
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-callout">
            <Trail crumbs={[{ label: "Memory" }]} />
          </nav>
        }
      />
      <PageShell scrollRef={scroller} onScroll={(top) => (view.scrollTop = top)}>
        <div className="flex flex-col gap-1">
          <h1 className="text-settings-title font-semibold text-foreground">Memory</h1>
          <p className="text-settings-page-desc text-muted-foreground">What Works remembers about you between conversations.</p>
        </div>
        {draft.trim() ? null : <MemorySuggestions focus={section === "suggested"} />}
        <ListToolbar
          query={draft}
          onQueryChange={setDraft}
          searchLabel="Search memories"
          placeholder="Search memories…"
          filter={{ label: "Type", groups: [{ label: "Type", value: kind, all: "", onChange: (next) => setKind(next as MemoryKind | ""), options: [{ value: "", label: "All types" }, ...KINDS.map(({ id, label }) => ({ value: id, label }))] }] }}
          count={items && list.data ? `${items.length} of ${total}` : undefined}
          className="mt-9"
        />
        <div data-testid="saved-memories" className="mt-5">
          <PaneCard title={query ? "Matching memories" : "Saved memories"} note="“In profile” means it is sent with every chat. Pinned memories are always in the profile.">
            <PaneQuery query={active}>
              {shown?.map((memory) => (
                <MemoryRow key={memory.id} memory={memory} onOpen={() => void navigate({ to: "/memory/$id", params: { id: memory.id } })} />
              ))}
              {items && items.length === 0 ? (
                <PaneBlock>
                  <EmptyState
                    icon={Brain}
                    action={
                      total > 0 ? (
                        <Button size={28} variant="secondary" onClick={() => { setDraft(""); setQuery(""); setKind(""); }}>
                          Clear search
                        </Button>
                      ) : undefined
                    }
                  >
                    {total > 0 ? "Nothing matches." : "No memories yet. Works saves things when you ask it to remember them."}
                  </EmptyState>
                </PaneBlock>
              ) : null}
              {!query && items && items.length > LIMIT ? (
                <PaneBlock className="flex justify-end py-1.5">
                  <Button size={24} variant="plain" aria-expanded={all} onClick={() => setAll((open) => !open)}>
                    {all ? "Show less" : `Show all ${items.length}`}
                  </Button>
                </PaneBlock>
              ) : null}
            </PaneQuery>
            <Row label="New memory" icon={<Plus aria-hidden="true" className="size-4 text-muted-foreground" />} onClick={() => void navigate({ to: "/memory/$id", params: { id: "new" } })} />
          </PaneCard>
        </div>
      </PageShell>
    </>
  );
}
