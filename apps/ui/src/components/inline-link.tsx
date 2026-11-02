import { useSyncExternalStore, type ReactNode } from "react";
import { Link2 } from "lucide-react";
import { splitLinks } from "@/lib/link-detect";
import {
  domainInitial,
  faviconsAvailable,
  faviconStatus,
  faviconUrl,
  markFaviconFailed,
  recordFaviconLoad,
  subscribeFavicons,
} from "@/lib/favicon-cache";

/** Ukuran & latar putih kecil supaya logo gelap (mis. GitHub) tetap terlihat di bubble/tema gelap. */
const ICON_CLASS = "mr-1 inline-block size-[1.05em] shrink-0 rounded-sm align-[-0.15em]";

/** Favicon domain; ikon link bila favicon tidak tersedia atau gagal dimuat. Dekoratif (alt kosong). */
export function LinkFavicon({ domain }: { domain: string }) {
  const status = useSyncExternalStore(
    subscribeFavicons,
    () => faviconStatus(domain),
    () => undefined,
  );
  if (!faviconsAvailable()) {
    return (
      <span aria-hidden="true" className={`${ICON_CLASS} bg-surface-2 text-center text-initial font-semibold leading-[1.05em] text-muted-foreground`} data-favicon-initial="">
        {domainInitial(domain)}
      </span>
    );
  }
  if (status === "error") {
    return <Link2 aria-hidden="true" className={`${ICON_CLASS} p-px`} data-favicon-fallback="" />;
  }
  return (
    <img
      src={faviconUrl(domain)}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      width={16}
      height={16}
      className={`${ICON_CLASS} bg-paper p-px`}
      // Gambar dari cache bisa selesai sebelum hidrasi sehingga onLoad terlewat.
      ref={(image) => {
        if (image?.complete && image.naturalWidth) recordFaviconLoad(domain, image);
      }}
      onLoad={(event) => recordFaviconLoad(domain, event.currentTarget)}
      onError={() => markFaviconFailed(domain)}
      data-favicon=""
    />
  );
}

/** `[favicon] URL` utuh yang membuka alamat aslinya di tab baru. */
export function InlineLink({
  href,
  domain,
  children,
  className = "underline underline-offset-2",
}: {
  href: string;
  domain: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      data-inline-link={domain}
    >
      <LinkFavicon domain={domain} />
      {children}
    </a>
  );
}

/** Teks biasa (pesan user) dengan setiap URL dirender sebagai `InlineLink`. */
export function LinkifiedText({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((segment, index) =>
        segment.link ? (
          <InlineLink key={index} href={segment.link.href} domain={segment.link.domain}>
            {segment.text}
          </InlineLink>
        ) : (
          segment.text
        ),
      )}
    </>
  );
}
