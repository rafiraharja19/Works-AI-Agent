import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

/**
 * URL tampilan untuk artifact gambar AI. Artifact baru menyimpan `storage_path` (folder `ai-generated/` di data lokal); berkas
 * itu hanya bisa diambil dengan token sesi, jadi diunduh lewat backend lalu dijadikan object URL. Artifact lama atau incognito
 * hanya punya `url` dan dipakai apa adanya. Galat (mis. berkas sudah dihapus) juga jatuh ke `url` lama.
 */
export function useAiImageUrl(artifact: Record<string, unknown>): string | null {
  const storagePath =
    typeof artifact.storage_path === "string" && artifact.storage_path
      ? artifact.storage_path
      : null;
  const fallback = typeof artifact.url === "string" && artifact.url ? artifact.url : null;
  const local = useQuery({
    queryKey: ["ai_image_url", storagePath],
    enabled: storagePath !== null,
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
    queryFn: async (): Promise<string | null> => {
      try {
        const path = (storagePath as string).split("/").map(encodeURIComponent).join("/");
        const response = await apiFetch(`/api/files/${path}`);
        return URL.createObjectURL(await response.blob());
      } catch {
        return null;
      }
    },
  });
  return local.data ?? fallback;
}
