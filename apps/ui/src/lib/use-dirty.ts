import { useCallback, useMemo, useRef, useState } from "react";

const isEqual = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Bandingkan draf dengan nilai tersimpan. `saveBlockedReason` dipasang sebagai alasan tombol primary nonaktif. */
export function useDirty<T>(saved: T, draft: T, equal: (a: T, b: T) => boolean = isEqual) {
  const dirty = !equal(saved, draft);
  return { dirty, saveBlockedReason: dirty ? null : "No changes to save." };
}

/**
 * Penjaga meninggalkan pane/modal. `leave(proceed)` langsung menjalankan `proceed` bila bersih;
 * bila kotor, membuka dialog dan menjalankan `proceed` hanya setelah Discard.
 */
export function useLeaveGuard(dirty: boolean) {
  const [open, setOpen] = useState(false);
  const pending = useRef<(() => void) | null>(null);

  const leave = useCallback(
    (proceed: () => void) => {
      if (!dirty) return proceed();
      pending.current = proceed;
      setOpen(true);
    },
    [dirty],
  );

  return useMemo(
    () => ({
      leave,
      dialogProps: {
        open,
        onKeepEditing: () => {
          pending.current = null;
          setOpen(false);
        },
        onDiscard: () => {
          const proceed = pending.current;
          pending.current = null;
          setOpen(false);
          proceed?.();
        },
      },
    }),
    [leave, open],
  );
}
