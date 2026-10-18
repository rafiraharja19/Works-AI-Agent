import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const AI_GENERATED_BUCKET = "ai-generated";
const SIGNED_URL_SECONDS = 60 * 60;

/**
 * URL tampilan untuk artifact gambar AI. Artifact baru menyimpan `storage_path` (bucket privat `ai-generated`), jadi URL
 * bertanda tangan dibuat ulang setiap kali dibutuhkan; artifact lama atau incognito hanya punya `url` dan dipakai apa adanya.
 * Galat pembuatan URL (mis. objek sudah dihapus) juga jatuh ke `url` lama.
 */
export function useAiImageUrl(artifact: Record<string, unknown>): string | null {
  const storagePath =
    typeof artifact.storage_path === "string" && artifact.storage_path
      ? artifact.storage_path
      : null;
  const fallback = typeof artifact.url === "string" && artifact.url ? artifact.url : null;
  const signed = useQuery({
    queryKey: ["ai_image_url", storagePath],
    enabled: storagePath !== null,
    retry: false,
    staleTime: (SIGNED_URL_SECONDS - 10 * 60) * 1000,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.storage
        .from(AI_GENERATED_BUCKET)
        .createSignedUrl(storagePath as string, SIGNED_URL_SECONDS);
      if (error || !data) return null;
      return data.signedUrl;
    },
  });
  return signed.data ?? fallback;
}
