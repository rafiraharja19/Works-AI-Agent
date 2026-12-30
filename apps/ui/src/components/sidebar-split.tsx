import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { readSidebarLayout, saveSidebarLayout } from "@/lib/sidebar-layout";

/** 38.2y: batas bawah = judul + satu Team + satu Bot, dan judul + dua chat. */
export const TEAMS_MIN = 128;
export const RECENTS_MIN = 128;
const KEY_STEP = 16;

/** Jendela terlalu pendek untuk kedua batas: batas mengalah, masing-masing paling banyak separuh. */
export function clampTeams(teams: number, total: number): number {
  return Math.min(total - Math.min(RECENTS_MIN, total / 2), Math.max(Math.min(TEAMS_MIN, total / 2), teams));
}

/** Perbandingan lewat flex-grow berbasis 0, jadi ikut tinggi jendela tanpa JavaScript. */
export function splitStyle(share: number, min: number): CSSProperties {
  return { flex: `${share} 1 0px`, minHeight: `min(${min}px, 50%)` };
}

/** Pembatas di antara bagian sebelum (Teams) dan sesudahnya (Recents). `share` kosong = pembagian otomatis (38.2w). */
export function SidebarSplitter({ share }: { share?: number }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; teams: number; total: number; next?: number } | null>(null);

  const sections = () => [rootRef.current?.previousElementSibling, rootRef.current?.nextElementSibling] as (HTMLElement | undefined)[];
  const measure = () => {
    const [teams = 0, recents = 0] = sections().map((node) => node?.getBoundingClientRect().height);
    return { teams, total: teams + recents };
  };
  const describe = (value: number, auto: boolean) => {
    const handle = handleRef.current;
    if (!handle) return;
    const percent = Math.round(value * 100);
    handle.setAttribute("aria-valuenow", String(percent));
    handle.setAttribute("aria-valuetext", `${auto ? "Automatic: " : ""}Teams ${percent}%, Recents ${100 - percent}%`);
  };
  const sync = () => {
    const { teams, total } = measure();
    describe(share ?? (total ? teams / total : 0.5), share === undefined);
  };
  useEffect(() => {
    sync();
    const observer = new ResizeObserver(sync);
    const [teams] = sections();
    if (teams) observer.observe(teams);
    return () => observer.disconnect();
  });

  const save = (teamsShare: number | undefined) => saveSidebarLayout({ ...readSidebarLayout(), teamsShare });
  const commit = (teams: number, total: number) => total && save(Math.round((teams / total) * 1000) / 1000);

  // Saat menyeret, gaya ditulis langsung ke dua bagian: daftarnya tidak dirender ulang per gerakan.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault(); // tanpa seleksi teks
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { y: event.clientY, ...measure() };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || !start.total || (start.next === undefined && event.clientY === start.y)) return;
    start.next = clampTeams(start.teams + event.clientY - start.y, start.total);
    const value = start.next / start.total;
    const [teams, recents] = sections();
    if (teams) Object.assign(teams.style, splitStyle(value, TEAMS_MIN));
    if (recents) Object.assign(recents.style, splitStyle(1 - value, RECENTS_MIN));
    describe(value, false);
  };
  const onPointerUp = () => {
    const start = drag.current;
    drag.current = null;
    if (start?.next !== undefined) commit(start.next, start.total);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      save(undefined);
      return;
    }
    const { teams, total } = measure();
    const next = { ArrowUp: teams - KEY_STEP, ArrowDown: teams + KEY_STEP, Home: 0, End: total }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    commit(clampTeams(next, total), total);
  };

  return (
    <div ref={rootRef} className="relative z-(--z-raised) h-0 shrink-0">
      {/* Gaya pegangan sama dengan pengubah lebar sidebar (app-sidebar.tsx), diputar mendatar. */}
      <div
        ref={handleRef}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize Teams and Recents"
        aria-valuemin={0}
        aria-valuemax={100}
        tabIndex={0}
        data-sidebar-split=""
        data-no-drag=""
        className="absolute inset-x-0 -top-1 flex h-2 cursor-ns-resize touch-none items-center justify-center after:h-0.5 after:w-7 after:rounded-full after:bg-border after:opacity-65 after:transition-[width,background-color,opacity] after:duration-(--duration-fast) hover:after:w-[52px] hover:after:bg-primary hover:after:opacity-100 focus-visible:after:w-[52px] focus-visible:after:bg-primary focus-visible:after:opacity-100 active:after:w-[52px] active:after:bg-primary active:after:opacity-100"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => save(undefined)}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
