/**
 * Scroll ke sebuah elemen HANYA di dalam area scroll terdekatnya.
 *
 * `element.scrollIntoView()` ikut menggeser SEMUA leluhur, termasuk pembungkus `overflow-hidden` (tanpa scrollbar
 * tetapi tetap bisa di-scroll lewat kode). Bila target tidak bisa disejajarkan di area scroll (mis. heading
 * terakhir yang isinya sudah habis), sisa pergeseran dilempar ke pembungkus itu sehingga seluruh tata letak
 * halaman (composer, sidebar) naik dan tidak kembali saat ganti percakapan.
 */

export type ScrollBlock = "start" | "center";

export interface ScrollGeometry {
  scrollTop: number;
  containerTop: number;
  containerHeight: number;
  targetTop: number;
  targetHeight: number;
  block: ScrollBlock;
}

/** scrollTop tujuan (belum di-clamp; `scrollTo` browser meng-clamp ke 0..scrollHeight-clientHeight). */
export function computeScrollTop(geometry: ScrollGeometry): number {
  const { scrollTop, containerTop, containerHeight, targetTop, targetHeight, block } = geometry;
  const offsetInContainer = targetTop - containerTop;
  const align = block === "center" ? (containerHeight - targetHeight) / 2 : 0;
  return Math.max(0, scrollTop + offsetInContainer - align);
}

/** Leluhur terdekat yang benar-benar bisa di-scroll pengguna (overflow-y auto/scroll). */
export function findScrollParent(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const overflowY = window.getComputedStyle(parent).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") return parent;
  }
  return null;
}

/** Batas menunggu `scrollend` (Safari belum mengirimnya) sebelum scroll dianggap selesai. */
export const SCROLL_SETTLE_FALLBACK_MS = 900;

export function scrollElementWithinContainer(
  target: HTMLElement,
  options: {
    block?: ScrollBlock;
    behavior?: ScrollBehavior;
    /** Dipanggil SEKALI saat scroll sudah sampai tujuan (atau tidak perlu bergerak / sudah mentok di ujung). */
    onSettled?: () => void;
  } = {},
): void {
  const { block = "start", behavior = "auto", onSettled } = options;
  const scroller = findScrollParent(target);
  if (!scroller) {
    // Tidak ada area scroll di dalam halaman: tidak ada tata letak yang perlu dilindungi.
    target.scrollIntoView({ block, behavior });
    onSettled?.();
    return;
  }
  const containerRect = scroller.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const top = computeScrollTop({
    scrollTop: scroller.scrollTop,
    containerTop: containerRect.top,
    containerHeight: scroller.clientHeight,
    targetTop: targetRect.top,
    targetHeight: targetRect.height,
    block,
  });
  if (!onSettled) {
    scroller.scrollTo({ top, behavior });
    return;
  }
  // Heading terakhir tidak bisa mencapai `top` (browser meng-clamp): jarak nyata dihitung setelah clamp.
  const reachable = Math.min(top, Math.max(0, scroller.scrollHeight - scroller.clientHeight));
  const noMovement = Math.abs(reachable - scroller.scrollTop) < 1;
  if (behavior !== "smooth" || noMovement) {
    scroller.scrollTo({ top, behavior });
    onSettled();
    return;
  }
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    scroller.removeEventListener("scrollend", settle);
    window.clearTimeout(timer);
    onSettled();
  };
  const timer = window.setTimeout(settle, SCROLL_SETTLE_FALLBACK_MS);
  scroller.addEventListener("scrollend", settle);
  scroller.scrollTo({ top, behavior });
}
