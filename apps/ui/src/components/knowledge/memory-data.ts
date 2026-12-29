import { useQuery } from "@tanstack/react-query";
import { memoryApi, type MemoryKind } from "@/lib/knowledge-api";
import { learningApi } from "@/lib/settings-api";

export const KINDS: Array<{ id: MemoryKind; label: string; hint: string }> = [
  { id: "preference", label: "Preference", hint: "How you like things done" },
  { id: "fact", label: "Fact", hint: "Something true about you or your work" },
  { id: "procedure", label: "Procedure", hint: "A way of doing something" },
  { id: "episode", label: "Episode", hint: "Something that happened" },
];

export const DELETE_MEMORY_TEXT = "Works will forget it completely. All its versions are deleted too.";

const PAGE = 500;

// shortcut: memuat semua memori karena backend tidak punya GET per id; paginasi di server bila jumlahnya ribuan.
export async function allMemories() {
  const first = await memoryApi.list(undefined, 0, PAGE);
  const memories = [...first.memories];
  while (memories.length < first.total) {
    const next = await memoryApi.list(undefined, memories.length, PAGE);
    if (next.memories.length === 0) break;
    memories.push(...next.memories);
  }
  return memories;
}

/** Usulan memori yang menunggu persetujuan (halaman Memory dan angka di sidebar). */
export function useMemorySuggestions(refetchInterval?: number) {
  return useQuery({ queryKey: ["learning-proposals"], queryFn: learningApi.proposals, refetchInterval, select: (proposals) => proposals.filter((proposal) => proposal.kind === "memory") });
}

/** Usulan skill dari Learning; diputuskan di Skills & tools. */
export function useSkillSuggestions(refetchInterval?: number) {
  return useQuery({ queryKey: ["learning-proposals"], queryFn: learningApi.proposals, refetchInterval, select: (proposals) => proposals.filter((proposal) => proposal.kind === "skill") });
}
