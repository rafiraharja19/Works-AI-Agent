import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/** Jarak (px) di atas/bawah area gulir tempat pesan tetap terpasang; di luarnya isi dilepas (L7.3). */
export const VIEWPORT_MARGIN = 1500;

/** Thread pendek tidak divirtualisasi: Ctrl+F, status lokal kartu, dan anchor tetap utuh. */
export const VIRTUALIZE_AFTER = 40;

/**
 * Pembungkus satu pesan.
 * - Thread pendek: `content-visibility: auto` + tinggi intrinsik terukur (render murah di luar layar).
 * - `virtualize` (thread panjang): isi pesan di luar `VIEWPORT_MARGIN` dilepas dari DOM dan diganti penampung setinggi hasil
 *   ukur terakhir (accordion activity yang sedang terbuka ikut terukur), dengan `id="msg-<id>"` yang sama supaya
 *   anchor/scroll/sorot tetap menemukan elemennya; mendekat ke area gulir memasang ulang isinya. Pesan `active`
 *   (mengalir / terakhir) tidak pernah dilepas. Pesan baru dipasang dulu agar tingginya terukur sebelum bisa dilepas.
 * shortcut: status lokal pesan (accordion dibuka, kuis) kembali ke bawaan setelah dilepas; Ctrl+F hanya menemukan pesan terpasang.
 */
export function ChatMessageViewport({
  children,
  active = false,
  virtualize = false,
  messageId,
}: {
  children: ReactNode;
  active?: boolean;
  virtualize?: boolean;
  messageId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const [near, setNear] = useState(true);
  const mounted = !virtualize || active || near;
  const measured = height !== undefined;

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined" || !mounted) return;
    const observer = new ResizeObserver(([entry]) => {
      const measured = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
      // Elemen yang dilewati layout dapat melaporkan nol/ukuran placeholder.
      if (measured > 0)
        setHeight((previous) =>
          Math.abs((previous ?? 0) - measured) > 1 ? Math.round(measured) : previous,
        );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [mounted]);

  useEffect(() => {
    const element = ref.current;
    if (!virtualize || !element || typeof IntersectionObserver === "undefined") return;
    // Tinggi harus sudah terukur sebelum isi boleh dilepas; tanpa itu penampung runtuh dan gulir melompat.
    if (!measured) return;
    const root = element.closest<HTMLElement>("[data-page-scroll]");
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root, rootMargin: `${VIEWPORT_MARGIN}px 0px` });
    observer.observe(element);
    return () => observer.disconnect();
  }, [virtualize, measured]);

  // Thread tervirtualisasi diukur apa adanya (tanpa content-visibility): perkiraan 800 px akan tertulis sebagai tinggi penampung.
  const style = active || virtualize
    ? undefined
    : ({ contentVisibility: "auto", containIntrinsicSize: `auto ${height ?? 800}px` } as CSSProperties);
  if (!mounted)
    return <div ref={ref} id={messageId ? `msg-${messageId}` : undefined} data-chat-viewport="" data-virtualized="" aria-hidden="true" style={{ height }} />;
  return (
    <div ref={ref} data-chat-viewport="" style={style}>
      {children}
    </div>
  );
}
