/**
 * Model pilihan di halaman awal (14b.10a-R): percakapan belum punya id, jadi pilihan disimpan sementara di sini dan
 * dikirim sebagai field `model` pada pesan pertama (backend menjadikannya override percakapan baru, seperti `/model`).
 */

const KEY = "works.pending-model";
// sessionStorage: pilihan bertahan saat halaman dimuat ulang sebelum pesan dikirim (N14b-51); gagal baca/tulis = abaikan.
const read = (): string | null => {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const write = (model: string | null): void => {
  try {
    if (model === null) window.sessionStorage.removeItem(KEY);
    else window.sessionStorage.setItem(KEY, model);
  } catch {
    /* penyimpanan tidak tersedia */
  }
};

let pending: string | null = read();
const listeners = new Set<() => void>();

export function peekPendingModel(): string | null {
  return pending;
}

export function setPendingModel(model: string | null): void {
  if (pending === model) return;
  pending = model;
  write(model);
  for (const listener of listeners) listener();
}

/** Ambil dan lupakan pilihan (dipanggil saat pesan pertama dikirim). */
export function takePendingModel(): string | null {
  const model = pending;
  setPendingModel(null);
  return model;
}

export function subscribePendingModel(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
