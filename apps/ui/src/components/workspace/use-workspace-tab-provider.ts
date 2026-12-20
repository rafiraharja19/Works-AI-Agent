import { useContext, useMemo, useSyncExternalStore } from "react";
import { QueryClient, QueryClientContext, useQuery } from "@tanstack/react-query";
import { apiJson } from "@/lib/api";
import { draftRuntimeKey, useConversationRuntime } from "@/lib/chat-store";
import { listMessages } from "@/lib/conversations";
import { getConversationModel, type SelectableModel } from "@/lib/model-command";
import { peekPendingModel, subscribePendingModel } from "@/lib/pending-model";
import { providersApi, type ModelEntry } from "@/lib/settings-api";
import { sanitizeProviderId, type WorkspaceTab } from "@/lib/workspace";

export type ModelCatalogRef = {
  id?: string;
  model_id?: string;
  provider_id?: string | null;
};

export type ModelsEndpointPayload = {
  selectable?: SelectableModel[];
  models?: ModelEntry[];
};

const FALLBACK_QUERY_CLIENT = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: Infinity } },
});

const MODEL_FAMILY_PATTERNS: ReadonlyArray<{ pattern: RegExp; providerId: string }> = [
  { pattern: /^(?:anthropic\/|claude[-_.\s])/i, providerId: "anthropic" },
  { pattern: /^(?:google\/)?(?:models\/)?(?:gemini|gemma)(?:[-_.\s]|$)/i, providerId: "gemini" },
  { pattern: /^(?:openai\/|(?:gpt|chatgpt|codex)[-_.\s]|o[134](?:[-_.\s]|$))/i, providerId: "openai" },
  { pattern: /^(?:mistral(?:ai)?\/|(?:mistral|codestral|mixtral|pixtral|ministral)[-_.\s])/i, providerId: "mistral" },
  { pattern: /^(?:(?:x-?ai)\/|grok[-_.\s])/i, providerId: "xai" },
  { pattern: /^(?:deepseek\/|deepseek[-_.\s])/i, providerId: "deepseek" },
  { pattern: /^ollama\//i, providerId: "ollama" },
  { pattern: /^lmstudio\//i, providerId: "lmstudio" },
  { pattern: /^openrouter\//i, providerId: "openrouter" },
  { pattern: /^groq\//i, providerId: "groq" },
  { pattern: /^together\//i, providerId: "together" },
  { pattern: /^fireworks\//i, providerId: "fireworks" },
  { pattern: /^cerebras\//i, providerId: "cerebras" },
];

/**
 * Memetakan id model (eksplisit percakapan, pesan asisten terakhir, atau role default) menjadi `providerId`
 * menggunakan daftar `/api/models` lebih dulu lalu heuristik awalan nama model resmi.
 */
export function inferProviderIdFromModel(
  modelId: string | null | undefined,
  entries?: readonly ModelCatalogRef[],
): string | undefined {
  if (!modelId) return undefined;
  const cleaned = modelId.trim();
  if (!cleaned) return undefined;

  if (entries) {
    for (const entry of entries) {
      const entryId = (entry.id ?? entry.model_id ?? "").trim();
      if (entryId && entryId === cleaned) {
        const fromEntry = sanitizeProviderId(entry.provider_id);
        if (fromEntry) return fromEntry;
      }
    }
  }

  for (const candidate of MODEL_FAMILY_PATTERNS) {
    if (candidate.pattern.test(cleaned)) {
      return candidate.providerId;
    }
  }

  return undefined;
}

/**
 * Mengambil provider default untuk chat dari `/api/roles` (`chat` -> `main` -> `agent_step`) dan `/api/models`.
 */
export function resolveDefaultChatProviderId(
  roles: Record<string, string[]> | undefined,
  entries?: readonly ModelCatalogRef[],
): string | undefined {
  if (!roles) return undefined;
  const defaultModel =
    roles.chat?.find((id) => Boolean(id?.trim())) ??
    roles.main?.find((id) => Boolean(id?.trim())) ??
    roles.agent_step?.find((id) => Boolean(id?.trim()));
  if (!defaultModel) return undefined;
  return inferProviderIdFromModel(defaultModel, entries);
}

/**
 * Resolusi `providerId` untuk chip tab `chat` (Poin 3 / 2A) dengan urutan prioritas tetap:
 * 1. Model eksplisit percakapan (`["conversation-model", id]` / `pendingModel` untuk draft).
 * 2. Model dari pesan assistant terakhir pada percakapan tersebut (`MessageRow.model`).
 * 3. Default chat provider aktif dari Settings (`/api/roles` + `/api/models`).
 * 4. Fallback `tab.providerId` atau `undefined` (ikon `Sparkles`).
 */
export function useWorkspaceTabProviderId(
  tab: WorkspaceTab,
  isActiveTab = true,
): string | undefined {
  const existingClient = useContext(QueryClientContext);
  const queryClient = existingClient ?? FALLBACK_QUERY_CLIENT;
  const queryEnabled = Boolean(existingClient) && tab.kind === "chat";

  const runtimeKey = tab.kind === "chat" ? (tab.conversationId ?? draftRuntimeKey(tab.id)) : null;
  const runtime = useConversationRuntime(runtimeKey);
  const pendingModel = useSyncExternalStore(subscribePendingModel, peekPendingModel);

  const convModelQuery = useQuery(
    {
      queryKey: ["conversation-model", tab.conversationId],
      queryFn: () => getConversationModel(tab.conversationId!),
      enabled: queryEnabled && Boolean(tab.conversationId),
      staleTime: 30_000,
      retry: false,
    },
    queryClient,
  );

  const usingLiveStoreMessages = Boolean(
    tab.kind === "chat" &&
      tab.conversationId &&
      runtime.messages.length > 0,
  );

  const previewMessagesQuery = useQuery(
    {
      queryKey: ["workspace-pane-preview", tab.conversationId],
      queryFn: () => listMessages(tab.conversationId!),
      enabled: queryEnabled && Boolean(tab.conversationId) && !usingLiveStoreMessages,
      staleTime: 15_000,
      retry: false,
    },
    queryClient,
  );

  const catalogQuery = useQuery(
    {
      queryKey: ["selectable-models"],
      queryFn: () => apiJson<ModelsEndpointPayload>("/api/models"),
      enabled: queryEnabled,
      staleTime: 60_000,
      retry: false,
    },
    queryClient,
  );

  const rolesQuery = useQuery(
    {
      queryKey: ["roles"],
      queryFn: () => providersApi.roles(),
      enabled: queryEnabled,
      staleTime: 60_000,
      retry: false,
    },
    queryClient,
  );

  return useMemo(() => {
    if (tab.kind !== "chat") return undefined;

    const mergedCatalog: ModelCatalogRef[] = [
      ...(convModelQuery.data?.available ?? []),
      ...(catalogQuery.data?.selectable ?? []),
      ...(catalogQuery.data?.models ?? []),
    ];

    // 1. Model eksplisit percakapan / pending draft model per runtime
    if (tab.conversationId) {
      const explicitModel = convModelQuery.data?.model;
      const fromExplicit = inferProviderIdFromModel(explicitModel, mergedCatalog);
      if (fromExplicit) return fromExplicit;
    } else {
      const draftModel = runtime.pendingModel ?? (isActiveTab ? pendingModel : null);
      if (draftModel) {
        const fromPending = inferProviderIdFromModel(draftModel, mergedCatalog);
        if (fromPending) return fromPending;
      }
    }

    // 2. Model dari pesan assistant terakhir
    if (tab.conversationId) {
      let lastAssistantModel: string | null | undefined;
      if (usingLiveStoreMessages) {
        for (let i = runtime.messages.length - 1; i >= 0; i -= 1) {
          const msg = runtime.messages[i]!;
          if (msg.role === "bot" && msg.model?.trim()) {
            lastAssistantModel = msg.model;
            break;
          }
        }
      } else {
        const rows = previewMessagesQuery.data ?? [];
        for (let i = rows.length - 1; i >= 0; i -= 1) {
          const row = rows[i]!;
          if ((row.role === "assistant" || row.role === "bot") && row.model?.trim()) {
            lastAssistantModel = row.model;
            break;
          }
        }
      }
      const fromLastAssistant = inferProviderIdFromModel(lastAssistantModel, mergedCatalog);
      if (fromLastAssistant) return fromLastAssistant;
    }

    // 3. Default chat provider aktif dari Settings (/api/roles + /api/models)
    const fromDefaultRole = resolveDefaultChatProviderId(rolesQuery.data, mergedCatalog);
    if (fromDefaultRole) return fromDefaultRole;

    // 4. Cadangan metadata tab atau undefined (-> Sparkles)
    return sanitizeProviderId(tab.providerId);
  }, [
    catalogQuery.data,
    convModelQuery.data,
    isActiveTab,
    pendingModel,
    previewMessagesQuery.data,
    rolesQuery.data,
    runtime.messages,
    runtime.pendingModel,
    tab.conversationId,
    tab.kind,
    tab.providerId,
    usingLiveStoreMessages,
  ]);
}
