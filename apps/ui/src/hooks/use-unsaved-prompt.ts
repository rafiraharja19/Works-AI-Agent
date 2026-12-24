import { useBlocker } from "@tanstack/react-router";
import { confirmAction } from "@/lib/confirm";

/** Tanya sebelum pindah halaman selagi `unsaved` (N-9); `save` yang berhasil melewati pertanyaan. */
export function useUnsavedPrompt(unsaved: boolean, save?: () => Promise<boolean>) {
  useBlocker({
    disabled: !unsaved,
    enableBeforeUnload: false,
    shouldBlockFn: async ({ current, next }) => {
      if (JSON.stringify([current.pathname, current.search]) === JSON.stringify([next.pathname, next.search]) || (await save?.())) return false;
      return !(await confirmAction("A value on this page has not been saved.", { title: "Discard unsaved changes?", confirmLabel: "Discard", destructive: true }));
    },
  });
}
