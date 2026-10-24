import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/**
 * Keadaan sidebar aplikasi yang dipakai bersama oleh sidebar dan toolbar tiap halaman.
 * Layar lebar (>= 768 px): sidebar menempel dan bisa dilipat; pilihan disimpan (`works.sidebarCollapsed`).
 * Layar sempit: sidebar berupa overlay; tombol toggle membukanya dan pilihan lipat tidak berubah.
 */
export const SIDEBAR_COLLAPSED_KEY = "works.sidebarCollapsed";
const WIDE_QUERY = "(min-width: 768px)";

type AppShell = {
  /** Sidebar terlihat saat ini (menempel dan tidak terlipat di layar lebar; overlay terbuka di layar sempit). */
  sidebarVisible: boolean;
  /** Dilipat oleh pengguna (hanya berlaku di layar lebar). */
  collapsed: boolean;
  overlayOpen: boolean;
  toggleSidebar: () => void;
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

function isWideNow(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(WIDE_QUERY).matches;
}

export function AppShellProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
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
        const next = !current;
        try {
          window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
        } catch {
          // penyimpanan diblokir: pilihan tetap berlaku untuk sesi ini
        }
        return next;
      });
    } else {
      setOverlayOpen((open) => !open);
    }
  }, []);

  const closeOverlay = useCallback(() => setOverlayOpen(false), []);

  const value = useMemo<AppShell>(
    () => ({ sidebarVisible: wide ? !collapsed : overlayOpen, collapsed, overlayOpen, toggleSidebar, closeOverlay }),
    [wide, collapsed, overlayOpen, toggleSidebar, closeOverlay],
  );
  return <AppShellContext.Provider value={value}>{children}</AppShellContext.Provider>;
}

const FALLBACK: AppShell = { sidebarVisible: true, collapsed: false, overlayOpen: false, toggleSidebar: () => undefined, closeOverlay: () => undefined };

/** Di luar provider (mis. tes komponen tunggal) tombol toggle tidak melakukan apa pun. */
export function useAppShell(): AppShell {
  return useContext(AppShellContext) ?? FALLBACK;
}
