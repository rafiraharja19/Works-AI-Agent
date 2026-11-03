/**
 * Model pilihan di halaman awal (14b.10a-R): percakapan belum punya id, jadi pilihan disimpan sementara di sini dan
 * dikirim sebagai field `model` pada pesan pertama (backend menjadikannya override percakapan baru, seperti `/model`).
 */

let pending: string | null = null;
const listeners = new Set<() => void>();

export function peekPendingModel(): string | null {
  return pending;
}

export function setPendingModel(model: string | null): void {
  if (pending === model) return;
  pending = model;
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
