import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/**
 * Keadaan sidebar aplikasi yang dipakai bersama oleh sidebar dan toolbar tiap halaman.
 * Layar lebar (>= 900 px): sidebar menempel dan bisa dilipat; pilihan disimpan (`works.sidebarCollapsed`).
 * Layar sempit: sidebar berupa overlay; tombol toggle membukanya dan pilihan lipat tidak berubah.
 * Tiga keadaan (14b.2): `expanded` (penuh), `rail` (hanya ikon), `hidden` (dilipat). `hidden` memakai kunci lama `works.sidebarCollapsed`;
 * `rail` disimpan terpisah (`works.sidebarRail`). Ctrl+B memutar expanded → rail → hidden.
 */
export const SIDEBAR_COLLAPSED_KEY = "works.sidebarCollapsed";
export const SIDEBAR_RAIL_KEY = "works.sidebarRail";
export const SIDEBAR_WIDTH_KEY = "works.sidebarWidth";
export const SIDEBAR_WIDTH_DEFAULT = 245;
export const SIDEBAR_WIDTH_RESET_EVENT = "works:sidebar-width-reset";
export type SidebarMode = "expanded" | "rail" | "hidden";
/** Di bawah lebar ini sidebar berupa overlay (14b.2g), bukan kolom yang menempel. */
export const DOCK_MIN_WIDTH_PX = 900;
const WIDE_QUERY = `(min-width: ${DOCK_MIN_WIDTH_PX}px)`;

export function resetSidebarWidth(): void {
  try {
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(SIDEBAR_WIDTH_DEFAULT));
  } catch {
    // penyimpanan diblokir: abaikan
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SIDEBAR_WIDTH_RESET_EVENT));
  }
}

type AppShell = {
  /** Sidebar terlihat saat ini (menempel dan tidak terlipat di layar lebar; overlay terbuka di layar sempit). */
  sidebarVisible: boolean;
  /** Dilipat oleh pengguna (hanya berlaku di layar lebar). */
  collapsed: boolean;
  /** Sidebar menempel sebagai kolom (jendela >= 900 px); false = overlay. */
  docked: boolean;
  /** Keadaan sidebar menempel di layar lebar. */
  mode: SidebarMode;
  overlayOpen: boolean;
  /** Modal Search (percakapan + memori); dibuka dari sidebar atau Ctrl+K. */
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  /** expanded → rail → hidden → expanded (layar lebar); di layar sempit sama dengan toggleSidebar. */
  cycleMode: () => void;
  /** Tombol lipat sidebar dan toggle toolbar (5.1): expanded ↔ rail; dari hidden kembali ke expanded; di layar sempit sama dengan toggleSidebar. */
  toggleRail: () => void;
  /** Mengatur mode rail secara eksplisit pada layar lebar (mis. auto-rail saat preset 4x1). */
  setRail: (rail: boolean) => void;
  closeOverlay: () => void;
};

const AppShellContext = createContext<AppShell | null>(null);

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function readRail(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_RAIL_KEY) === "1";
  } catch {
    return false;
  }
}

function store(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, value ? "1" : "0");
  } catch {
    // penyimpanan diblokir: pilihan tetap berlaku untuk sesi ini
  }
}

function isWideNow(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(WIDE_QUERY).matches;
}

export function AppShellProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [railed, setRailed] = useState(readRail);
  const [searchOpen, setSearchOpen] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [wide, setWide] = useState(isWideNow);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(WIDE_QUERY);
    const update = () => {
      const next = isWideNow();
      setWide(next);
      if (next) setOverlayOpen(false); // overlay tidak berlaku lagi di layar lebar
    };
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const toggleSidebar = useCallback(() => {
    if (isWideNow()) {
      setCollapsed((current) => {
        store(SIDEBAR_COLLAPSED_KEY, !current);
        return !current;
      });
    } else {
      setOverlayOpen((open) => !open);
    }
  }, []);

  const cycleMode = useCallback(() => {
    if (!isWideNow()) {
      setOverlayOpen((open) => !open);
      return;
    }
    // expanded → rail → hidden → expanded
    if (collapsed) {
      setCollapsed(false);
      setRailed(false);
      store(SIDEBAR_COLLAPSED_KEY, false);
      store(SIDEBAR_RAIL_KEY, false);
    } else if (railed) {
      setCollapsed(true);
      store(SIDEBAR_COLLAPSED_KEY, true);
    } else {
      setRailed(true);
      store(SIDEBAR_RAIL_KEY, true);
    }
  }, [collapsed, railed]);

  const toggleRail = useCallback(() => {
    if (!isWideNow()) {
      setOverlayOpen((open) => !open);
      return;
    }
    const nextRail = collapsed ? false : !railed;
    setCollapsed(false);
    setRailed(nextRail);
    store(SIDEBAR_COLLAPSED_KEY, false);
    store(SIDEBAR_RAIL_KEY, nextRail);
  }, [collapsed, railed]);

  const setRail = useCallback((rail: boolean) => {
    if (!isWideNow()) return;
    setCollapsed(false);
    setRailed(rail);
    store(SIDEBAR_COLLAPSED_KEY, false);
    store(SIDEBAR_RAIL_KEY, rail);
  }, []);

  const closeOverlay = useCallback(() => setOverlayOpen(false), []);

  const value = useMemo<AppShell>(
    () => ({
      sidebarVisible: wide ? !collapsed : overlayOpen,
      collapsed,
      docked: wide,
      mode: collapsed ? "hidden" : railed ? "rail" : "expanded",
      overlayOpen,
      searchOpen,
      setSearchOpen,
      toggleSidebar,
      cycleMode,
      toggleRail,
      setRail,
      closeOverlay,
    }),
    [wide, collapsed, railed, overlayOpen, searchOpen, toggleSidebar, cycleMode, toggleRail, setRail, closeOverlay],
  );
  return <AppShellContext.Provider value={value}>{children}</AppShellContext.Provider>;
}

const FALLBACK: AppShell = { sidebarVisible: true, collapsed: false, docked: true, mode: "expanded", overlayOpen: false, searchOpen: false, setSearchOpen: () => undefined, toggleSidebar: () => undefined, cycleMode: () => undefined, toggleRail: () => undefined, setRail: () => undefined, closeOverlay: () => undefined };

/** Di luar provider (mis. tes komponen tunggal) tombol toggle tidak melakukan apa pun. */
export function useAppShell(): AppShell {
  return useContext(AppShellContext) ?? FALLBACK;
}
