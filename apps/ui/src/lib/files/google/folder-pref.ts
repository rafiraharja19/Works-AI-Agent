export interface DriveFolder {
  id: string;
  name: string;
}

const KEY = "works.drive.folder";
const listeners = new Set<() => void>();

/** Hanya ID dan nama folder yang diingat di browser ini (bukan token). Gagal/ditolak => tanpa preferensi. */
export function readDriveFolderRaw(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function parseDriveFolder(raw: string | null): DriveFolder | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<DriveFolder>;
    return typeof value.id === "string" && value.id && typeof value.name === "string"
      ? { id: value.id, name: value.name }
      : null;
  } catch {
    return null;
  }
}

export function getDriveFolder(): DriveFolder | null {
  return parseDriveFolder(readDriveFolderRaw());
}

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function setDriveFolder(folder: DriveFolder): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ id: folder.id, name: folder.name }));
  } catch {
    /* penyimpanan tak tersedia: folder hanya berlaku untuk penyimpanan ini */
  }
  emit();
}

export function clearDriveFolder(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* abaikan */
  }
  emit();
}

export function subscribeDriveFolder(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
