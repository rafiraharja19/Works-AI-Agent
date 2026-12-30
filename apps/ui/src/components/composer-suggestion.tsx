import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { UnstyledButton } from "@/components/ui/unstyled";
import { apiJson } from "@/lib/api";
import type { ConversationRuntime } from "@/lib/chat-store";
import { cn } from "@/lib/utils";

const subscribeVisibility = (onChange: () => void) => {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
};
const isVisible = () => document.visibilityState === "visible";

/**
 * Saran pesan berikutnya (38.2r, rencana-saran-pesan.md §4–§5). Diminta hanya untuk jawaban yang selesai selama
 * aplikasi berjalan (`freshAnswerId`) saat chat terlihat; kunci memakai id jawaban, jadi hasil basi tidak pernah tampil.
 * `conversationId` `null` = chat ini tidak boleh diberi saran (antrean, pertanyaan menunggu, incognito, dll.).
 */
export function useNextPrompt(conversationId: string | null, runtime: ConversationRuntime): { text: string | null; dismiss: () => void } {
  const queryClient = useQueryClient();
  const visible = useSyncExternalStore(subscribeVisibility, isVisible, () => false);
  const last = runtime.messages.at(-1)?.id;
  const answerId = conversationId && !runtime.pending && last !== undefined && last === runtime.freshAnswerId ? last : null;
  const settings = useQuery({
    queryKey: ["ui-settings"],
    queryFn: () => apiJson<{ suggest_next_message?: boolean }>("/api/ui-settings"),
    staleTime: 60_000,
    enabled: answerId !== null,
    retry: false,
  });
  // Web remote tidak boleh membaca setelan (bukan rute yang diizinkan): server yang menegakkan sakelar mati, tanpa panggilan model.
  const allowed = settings.data ? settings.data.suggest_next_message !== false : settings.isError;
  const queryKey = ["next-prompt", conversationId, answerId];
  const query = useQuery({
    queryKey,
    queryFn: () => apiJson<{ suggestion: string | null }>(`/api/conversations/${conversationId}/next-prompt`, { method: "POST", json: { message_id: answerId } }),
    enabled: answerId !== null && allowed && visible,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
  return {
    text: answerId && allowed ? (query.data?.suggestion ?? null) : null,
    // Esc: per jawaban, jadi bertahan saat composer dipasang ulang dan hilang sendiri pada jawaban berikutnya.
    dismiss: () => queryClient.setQueryData(queryKey, { suggestion: null }),
  };
}

/** Lencana "Tab" (layar sentuh: tombol "Use"). Di luar urutan Tab: dari kolom, `Tab` sendiri sudah menerima saran. */
function SuggestionKey({ touch, onAccept }: { touch: boolean; onAccept: () => void }) {
  return (
    <UnstyledButton
      type="button"
      tabIndex={-1}
      aria-label="Use suggestion"
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.stopPropagation();
        onAccept();
      }}
      className={cn(
        "pointer-events-auto ml-2 inline-flex shrink-0 items-center border-hairline-strong bg-surface text-composer-muted hover:text-composer-foreground",
        touch ? "h-8 rounded-full px-3.5 text-footnote text-composer-foreground" : "h-5 rounded-sm px-1.5 align-middle text-caption font-medium",
      )}
    >
      {touch ? "Use" : "Tab"}
    </UnstyledButton>
  );
}

/** Teks redup di kolom: `collapsed` = satu baris terpotong dengan lencana yang selalu terlihat. */
export function SuggestionGhost({ text, collapsed, onAccept }: { text: string; collapsed: boolean; onAccept: () => void }) {
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (collapsed)
    return (
      <span className="composer-ghost flex min-w-0 items-center">
        <span data-suggestion-text="" aria-hidden="true" title={text} className="min-w-0 truncate">{text}</span>
        <SuggestionKey touch={touch} onAccept={onAccept} />
      </span>
    );
  return (
    <div className={cn("composer-ghost pointer-events-none py-1.5 pl-1 text-left text-composer-muted [grid-area:1/1]", touch && "flex items-start")}>
      <span data-suggestion-text="" aria-hidden="true" className={cn("break-words", touch && "composer-ghost-clamp min-w-0 flex-1")}>{text}</span>
      <SuggestionKey touch={touch} onAccept={onAccept} />
    </div>
  );
}
