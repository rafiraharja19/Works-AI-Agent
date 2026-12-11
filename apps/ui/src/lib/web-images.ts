// Foto hasil web_search dimuat lewat backend lokal (31.11 B): CSP img-src tetap tanpa https:, jadi
// <img> tidak pernah menyentuh situs luar; backend mengambilnya (SSRF dijaga) dan UI memakai blob URL.
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

const blobs = new Map<string, Promise<string | null>>();

/** Foto web sebagai blob URL lewat `/api/web-images`; gagal -> null. Di-cache per URL. */
export function loadWebImage(url: string): Promise<string | null> {
  let found = blobs.get(url);
  if (!found) {
    found = apiFetch(`/api/web-images?u=${encodeURIComponent(url)}`)
      .then((response) => response.blob())
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => null);
    blobs.set(url, found);
  }
  return found;
}

/** undefined = memuat, null = gagal, string = blob URL. */
export function useWebImage(url: string): string | null | undefined {
  const [state, setState] = useState<{ url: string; src: string | null } | null>(null);
  useEffect(() => {
    let active = true;
    void loadWebImage(url).then((src) => {
      if (active) setState({ url, src });
    });
    return () => {
      active = false;
    };
  }, [url]);
  return state?.url === url ? state.src : undefined;
}
