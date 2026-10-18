/** Efek diinjeksi: uji race/hapus gagal tanpa backend dan tanpa mengimpor store. */
export async function guardedEdit(options: {
  isCurrent: () => boolean;
  resolveCutoff: () => Promise<string | null>;
  deleteHistory: (cutoff: string) => Promise<void>;
  commit: () => Promise<boolean>;
}): Promise<"sent" | "send_failed" | "scope_changed" | "delete_failed"> {
  if (!options.isCurrent()) return "scope_changed";
  try {
    const cutoff = await options.resolveCutoff();
    if (!options.isCurrent()) return "scope_changed";
    if (cutoff !== null) {
      await options.deleteHistory(cutoff);
      if (!options.isCurrent()) return "scope_changed";
    }
  } catch {
    return options.isCurrent() ? "delete_failed" : "scope_changed";
  }
  return (await options.commit()) ? "sent" : "send_failed";
}

/** Adaptasi aditif untuk pemulihan lampiran; guardedEdit lama tetap tersedia. */
export async function prepareScopedEdit(options: {
  isCurrent: () => boolean;
  prepare: () => Promise<void>;
  remove: () => Promise<void>;
}): Promise<"ready" | "scope_changed" | "delete_failed"> {
  const result = await guardedEdit({
    isCurrent: options.isCurrent,
    resolveCutoff: async () => {
      await options.prepare();
      return "prepared";
    },
    deleteHistory: options.remove,
    commit: async () => true,
  });
  return result === "sent" ? "ready" : result === "scope_changed" ? result : "delete_failed";
}
