import { useQuery } from "@tanstack/react-query";
import { apiJson, isRemoteBrowser } from "@/lib/api";

/** Jawaban `GET|PUT|DELETE /api/conversations/{id}/project-trust` (37.3; hanya desktop). */
export type ProjectTrust = {
  folder: string | null;
  status: "untrusted" | "trusted" | "changed";
  trustable: boolean;
  sha256: string | null;
  findings: string[];
  items: { file: string; kind: "hook" | "setting"; name: string; matcher: string | null; command: string | null }[];
  env: { file: string; name: string; value: string }[];
  files: { name: string; content: string | null; truncated: boolean; readable: boolean }[];
  instructions: string[];
};

export const OPEN_EVENT = "works:folder-trust";

/** Ada settings atau petunjuk proyek yang perlu dipercaya (sudah atau belum). */
export const hasProjectSettings = (state: ProjectTrust | null): state is ProjectTrust => Boolean(state?.folder && state.findings.length);

export function openFolderTrust(conversationId: string, returnTo?: HTMLElement | null) {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { conversationId, returnTo } }));
}

export const trustUrl = (conversationId: string) => `/api/conversations/${encodeURIComponent(conversationId)}/project-trust`;

/** `null` = tidak ada yang perlu diketahui: mesin Works (rute percaya tidak pernah dipanggil), Web Remote, atau belum dimuat. */
export function useProjectTrust(conversationId: string | null): ProjectTrust | null {
  const base = `/api/conversations/${encodeURIComponent(conversationId ?? "")}`;
  const engine = useQuery({
    queryKey: ["conversation-engine", conversationId],
    queryFn: () => apiJson<{ engine: string | null }>(`${base}/engine`),
    enabled: Boolean(conversationId) && !isRemoteBrowser(),
    retry: false,
  }).data?.engine;
  const folder = useQuery({
    queryKey: ["work-folder", conversationId],
    queryFn: () => apiJson<{ work_folder: string | null }>(`${base}/work-folder`),
    enabled: Boolean(engine),
    retry: false,
  });
  const trust = useQuery({
    queryKey: ["project-trust", conversationId, folder.data?.work_folder ?? null],
    queryFn: () => apiJson<ProjectTrust>(`${base}/project-trust`),
    enabled: Boolean(engine) && folder.isFetched,
    retry: false,
    refetchOnWindowFocus: "always",
  });
  return engine ? (trust.data ?? null) : null;
}
