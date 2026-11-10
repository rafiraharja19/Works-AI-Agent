import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryState } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { PaneCard } from "@/components/settings/usage-section";
import { memoryApi, type Memory } from "@/lib/knowledge-api";
import { toast } from "sonner";

const UNDO_MS = 5000;
const day = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

/** 14b 8.3: "What Works remembers". Forget = hapus tertunda di klien (DELETE dikirim setelah 5 detik; Undo membatalkan). Memori bertipe preference. */
export function RemembersCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["memories", "preference"], queryFn: () => memoryApi.list("preference", 0, 100) });
  const [hidden, setHidden] = useState<Memory[]>([]);
  const pending = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const [undo, setUndo] = useState<string | null>(null);

  const commit = async (id: string) => {
    pending.current.delete(id);
    setUndo((current) => (current === id ? null : current));
    try {
      await memoryApi.remove(id);
    } catch {
      toast.error("Could not forget that preference.");
    }
    await queryClient.invalidateQueries({ queryKey: ["memories"] });
    setHidden((list) => list.filter((m) => m.id !== id));
  };
  // Keluar dari pane dalam 5 detik: hapusan yang tertunda tetap dikirim (Forget sudah diputuskan).
  useEffect(() => () => pending.current.forEach((timer, id) => (clearTimeout(timer), void memoryApi.remove(id).catch(() => undefined))), []);

  const forget = (memory: Memory) => {
    setHidden((list) => [...list, memory]);
    setUndo(memory.id);
    pending.current.set(memory.id, setTimeout(() => void commit(memory.id), UNDO_MS));
  };
  const restore = (id: string) => {
    clearTimeout(pending.current.get(id));
    pending.current.delete(id);
    setHidden((list) => list.filter((m) => m.id !== id));
    setUndo(null);
  };

  const gone = new Set(hidden.map((m) => m.id));
  const items = (query.data?.memories ?? []).filter((m) => m.state !== "archived" && !gone.has(m.id));

  return (
    <>
      <PaneCard
        title="What Works remembers"
        badge={<span className="rounded-full bg-accent/10 px-1.5 text-caption font-medium text-accent-link">New</span>}
        actions={query.data ? <small className="text-footnote text-muted-foreground">{items.length === 1 ? "1 preference" : `${items.length} preferences`}</small> : null}
      >
        <QueryState query={query}>
          {items.length === 0 ? <p className="border-t border-border px-3.5 py-2 text-footnote text-muted-foreground">Nothing remembered yet. Preferences you tell Works show up here.</p> : null}
          {items.map((memory) => (
            <div key={memory.id} className="flex items-center gap-2.5 border-t border-border px-3.5 py-2 text-callout text-foreground">
              {memory.content}
              <span className="text-footnote text-muted-foreground">
                {memory.source === "user" ? "added by you" : "from chat"} · {day.format(new Date(memory.created_at))}
              </span>
              <span className="ml-auto flex items-center gap-1.5">
                <Button size="sm" variant="secondary" aria-label={`Forget: ${memory.content}`} onClick={() => forget(memory)}>
                  Forget
                </Button>
              </span>
            </div>
          ))}
        </QueryState>
      </PaneCard>
      {undo ? (
        <div role="status" className="fixed bottom-6 left-1/2 z-(--z-toast) flex -translate-x-1/2 items-center gap-3 rounded-lg bg-primary px-3 py-2 text-footnote text-primary-foreground">
          Forgot preference
          <UnstyledButton type="button" className="underline" onClick={() => restore(undo)}>
            Undo
          </UnstyledButton>
        </div>
      ) : null}
    </>
  );
}
