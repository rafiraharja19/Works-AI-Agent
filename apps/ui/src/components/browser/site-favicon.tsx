import { useEffect, useState, type ReactNode } from "react";
import { faviconUrl, loadLocalFavicon } from "@/lib/favicon-cache";

/** Hostname dari URL http(s); selain itu "" (tanpa permintaan favicon). */
export function faviconHost(url: string): string {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname : "";
  } catch {
    return "";
  }
}

/**
 * Favicon situs lewat backend lokal `/api/favicon` (fetch berotorisasi -> blob, tanpa cookie/partisi agen, `<img>` tidak membawa token).
 * Gagal atau belum dimuat -> `fallback` (huruf atau globe).
 */
export function SiteFavicon({ url, className, fallback }: { url: string; className?: string; fallback: ReactNode }) {
  const host = faviconHost(url);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setSrc(null);
    if (host) void loadLocalFavicon(faviconUrl(host)).then((blob) => live && setSrc(blob));
    return () => {
      live = false;
    };
  }, [host]);
  return src ? <img data-site-favicon={host} src={src} alt="" className={className} onError={() => setSrc(null)} /> : <>{fallback}</>;
}
