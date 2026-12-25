import { Badge } from "@/components/kit";
import { KINDS } from "@/components/knowledge/memory-data";
import { formatWhen } from "@/lib/format-when";
import type { Memory } from "@/lib/knowledge-api";

/** Jenis, keadaan, asal, dan pemakaian satu memori (daftar dan rincian). */
export function MemoryMeta({ memory }: { memory: Memory }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge>{KINDS.find((kind) => kind.id === memory.kind)?.label ?? memory.kind}</Badge>
      {memory.state === "stale" ? <Badge tone="warn">Not used for a while</Badge> : null}
      {memory.state === "archived" ? <Badge tone="warn">Archived: hidden from Works</Badge> : null}
      <span>{memory.source === "user" ? "added by you" : "learned by Works"}</span>
      <span>{formatWhen(memory.created_at)}</span>
      {memory.use_count > 0 ? <span>used {memory.use_count}×</span> : null}
      {memory.via ? <span>match: {memory.via.join(" + ")}</span> : null}
    </span>
  );
}
