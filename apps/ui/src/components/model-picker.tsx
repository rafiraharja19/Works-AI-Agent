import { useRef, useState, useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";
import { notify } from "@/lib/notify";
import { ProviderLogo, providerGroupLabel } from "@/components/provider-logo";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UnstyledButton } from "@/components/ui/unstyled";
import { apiJson } from "@/lib/api";
import { setRuntimePendingModel, useConversationRuntime } from "@/lib/chat-store";
import { getConversationModel, setConversationModel, type SelectableModel } from "@/lib/model-command";
import { peekPendingModel, setPendingModel, subscribePendingModel } from "@/lib/pending-model";

type ProviderModelGroup = {
  providerId: string;
  label: string;
  models: SelectableModel[];
};

function groupModelsByProvider(available: SelectableModel[]): ProviderModelGroup[] {
  const groups: ProviderModelGroup[] = [];
  const indexByProvider = new Map<string, number>();
  for (const item of available) {
    const key = item.provider_id.trim().toLowerCase() || "other";
    const existing = indexByProvider.get(key);
    if (existing !== undefined) {
      groups[existing]!.models.push(item);
    } else {
      indexByProvider.set(key, groups.length);
      groups.push({
        providerId: item.provider_id,
        label: providerGroupLabel(item.provider_id),
        models: [item],
      });
    }
  }
  return groups;
}

/**
 * Pemilih model per percakapan (14b.10a-2, 25d.3): daftar dikelompokkan per provider dengan logo lokal
 * di kiri nama model, area daftar maks. 300 px lalu gulir, dan "Manage models…" tetap terlihat di bawah.
 * Memakai endpoint `/conversations/{id}/model` yang sama dengan `/model`.
 */
export function ModelPicker({
  conversationId,
  runtimeKey,
  disabled,
}: {
  conversationId: string | null | undefined;
  runtimeKey?: string | null;
  disabled?: boolean;
}) {
  const queryClient = useQueryClient();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const key = ["conversation-model", conversationId];
  const state = useQuery({ queryKey: key, queryFn: () => getConversationModel(conversationId!), enabled: Boolean(conversationId), staleTime: 30_000, retry: false });
  // Halaman awal (belum ada percakapan): pilihan ditahan per runtime (atau fallback global bila tanpa runtimeKey).
  const draft = conversationId === null;
  const runtime = useConversationRuntime(draft && runtimeKey ? runtimeKey : null);
  const pending = useSyncExternalStore(subscribePendingModel, peekPendingModel);
  const selectable = useQuery({ queryKey: ["selectable-models"], queryFn: () => apiJson<{ selectable?: SelectableModel[] }>("/api/models"), enabled: draft, staleTime: 30_000, retry: false });
  const available = draft ? (selectable.data?.selectable ?? []) : (state.data?.available ?? []);
  const groups = groupModelsByProvider(available);
  const current = draft ? (runtimeKey ? runtime.pendingModel : pending) : (state.data?.model ?? null);
  const auto = "Auto";
  const label = current ?? auto;
  const currentProvider = current === null ? undefined : available.find((item) => item.id === current)?.provider_id;
  const choose = async (next: string | null) => {
    if (draft) {
      if (runtimeKey) setRuntimePendingModel(runtimeKey, next);
      else setPendingModel(next);
      return;
    }
    if (!conversationId || busy || next === current) return;
    setBusy(true);
    try {
      await setConversationModel(conversationId, next);
      await queryClient.invalidateQueries({ queryKey: key });
    } catch (error) {
      notify.error("Could not change the model.", { cause: error });
    } finally {
      setBusy(false);
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <UnstyledButton
          ref={triggerRef}
          type="button"
          data-hit
          data-model-picker=""
          disabled={disabled || (conversationId === undefined) || busy}
          aria-label={`Model: ${label}`}
          className="inline-flex h-7 max-w-40 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-footnote text-composer-muted transition-colors hover:bg-surface hover:text-composer-foreground disabled:cursor-not-allowed disabled:opacity-60"
        >
          {currentProvider === undefined ? null : <ProviderLogo providerId={currentProvider} />}
          <span className="min-w-0 truncate">{label}</span>
          <ChevronDown className="icon-sm shrink-0" aria-hidden />
        </UnstyledButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side="top"
        className="w-72 max-w-[90vw] overflow-hidden"
        onCloseAutoFocus={(event) => {
          // Setelah memilih, kembali mengetik di composer pane ini, bukan pane pertama di dokumen.
          const scope = triggerRef.current?.closest("[data-pane-group], [data-chat-composer]") ?? document;
          const editor = scope.querySelector<HTMLElement>("[data-composer-input]");
          if (editor) {
            event.preventDefault();
            editor.focus();
          }
        }}
      >
        <div data-model-picker-list="" className="max-h-[300px] overflow-y-auto overflow-x-hidden">
          <DropdownMenuItem onSelect={() => void choose(null)}>
            <span className="min-w-0 flex-1">
              <span className="block">{auto}</span>
              <span className="block text-caption leading-[1.35] text-muted-foreground">Works picks the model for each task</span>
            </span>
            {current === null ? <Check className="text-accent-link" aria-hidden /> : null}
          </DropdownMenuItem>
          {groups.map((group) => (
            <DropdownMenuGroup key={group.providerId} data-provider-group={group.providerId}>
              <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
              {group.models.map((item) => (
                <DropdownMenuItem key={item.id} onSelect={() => void choose(item.id)}>
                  <ProviderLogo providerId={item.provider_id} />
                  <span className="min-w-0 flex-1 truncate">{item.id}</span>
                  {current === item.id ? <Check className="text-accent-link" aria-hidden /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          ))}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="text-accent-link">
          <Link to="/settings" search={{ section: "models" }}>
            Manage models…
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
