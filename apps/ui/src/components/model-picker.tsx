import { useState, useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UnstyledButton } from "@/components/ui/unstyled";
import { apiJson } from "@/lib/api";
import { getConversationModel, setConversationModel, type SelectableModel } from "@/lib/model-command";
import { peekPendingModel, setPendingModel, subscribePendingModel } from "@/lib/pending-model";
import { useI18n } from "@/lib/i18n";

/**
 * Pemilih model per percakapan (14b.10a-2): nama + penyedia satu baris + tanda centang, lalu "More models" ke
 * Settings › Models & keys. Memakai endpoint `/conversations/{id}/model` yang sama dengan `/model`. Tanpa percakapan
 * tersimpan pemilih dinonaktifkan (model baru bisa dipilih setelah pesan pertama).
 */
export function ModelPicker({ conversationId, disabled }: { conversationId: string | null | undefined; disabled?: boolean }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const key = ["conversation-model", conversationId];
  const state = useQuery({ queryKey: key, queryFn: () => getConversationModel(conversationId!), enabled: Boolean(conversationId), staleTime: 30_000, retry: false });
  // Halaman awal (belum ada percakapan): pilihan ditahan sementara dan dikirim bersama pesan pertama.
  const draft = conversationId === null;
  const pending = useSyncExternalStore(subscribePendingModel, peekPendingModel);
  const selectable = useQuery({ queryKey: ["selectable-models"], queryFn: () => apiJson<{ selectable?: SelectableModel[] }>("/api/models"), enabled: draft, staleTime: 30_000, retry: false });
  const available = draft ? (selectable.data?.selectable ?? []) : (state.data?.available ?? []);
  const current = draft ? pending : (state.data?.model ?? null);
  const auto = t("bot.modelAuto");
  const label = current ?? auto;
  const choose = async (next: string | null) => {
    if (draft) return setPendingModel(next);
    if (!conversationId || busy || next === current) return;
    setBusy(true);
    try {
      await setConversationModel(conversationId, next);
      await queryClient.invalidateQueries({ queryKey: key });
      toast.success(next ? t("bot.modelSet", { model: next }) : t("bot.modelCleared"));
    } catch {
      toast.error(t("bot.modelFailed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <UnstyledButton
          type="button"
          data-hit
          data-model-picker=""
          disabled={disabled || (conversationId === undefined) || busy}
          aria-label={t("bot.modelPicker", { model: label })}
          className="inline-flex h-8 max-w-40 shrink-0 items-center gap-1 rounded-md px-2 text-footnote text-composer-muted transition-colors hover:bg-composer-foreground/10 hover:text-composer-foreground disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span className="min-w-0 truncate">{label}</span>
          <ChevronDown className="icon-sm shrink-0" aria-hidden />
        </UnstyledButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-72 max-w-[90vw]" onCloseAutoFocus={(event) => {
          // Setelah memilih, kembali mengetik: fokus ke area tulis, bukan ke tombol pemilih.
          const editor = document.querySelector<HTMLElement>("[data-composer-input]");
          if (editor) {
            event.preventDefault();
            editor.focus();
          }
        }}>
        <DropdownMenuItem className="gap-2" onSelect={() => void choose(null)}>
          <span className="min-w-0 flex-1">
            <span className="block text-body">{auto}</span>
            <span className="block text-footnote text-muted-foreground">{t("bot.modelAutoHint")}</span>
          </span>
          {current === null ? <Check className="icon-md shrink-0" aria-hidden /> : null}
        </DropdownMenuItem>
        {available.map((item) => (
          <DropdownMenuItem key={item.id} className="gap-2" onSelect={() => void choose(item.id)}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body">{item.id}</span>
              <span className="block truncate text-footnote text-muted-foreground">{item.provider_id}</span>
            </span>
            {current === item.id ? <Check className="icon-md shrink-0" aria-hidden /> : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/settings" search={{ section: "models" }} className="text-body">
            {t("bot.moreModels")}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
