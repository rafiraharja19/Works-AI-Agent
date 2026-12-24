import { useLayoutEffect, useReducer, useRef, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";

// N-9: keadaan daftar bertahan selama aplikasi terbuka, per QueryClient supaya tes tidak saling mewarisi.
const views = new WeakMap<QueryClient, Map<string, object>>();

/** Cari, saringan, "Show all", dan gulir satu daftar; gulir dipulihkan sekali setelah `ready`. */
export function useListView<T extends object>(key: string, initial: T, ready = true) {
  const queryClient = useQueryClient();
  const [view] = useState(() => {
    const all = views.get(queryClient) ?? new Map<string, object>();
    views.set(queryClient, all);
    if (!all.has(key)) all.set(key, { ...initial, scrollTop: 0 });
    return all.get(key) as T & { scrollTop: number };
  });
  const [, render] = useReducer((count: number) => count + 1, 0);
  const scroller = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (restored.current || !ready || !scroller.current) return;
    restored.current = true;
    scroller.current.scrollTop = view.scrollTop;
  }, [ready, view]);
  return {
    view,
    set: (patch: Partial<T>) => {
      Object.assign(view, patch);
      render();
    },
    scroll: { scrollRef: scroller, onScroll: (top: number) => void (view.scrollTop = top) },
  };
}
