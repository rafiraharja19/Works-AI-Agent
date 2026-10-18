import { cameraSource } from "./sources/camera";
import { driveSource } from "./sources/drive";
import { localSource } from "./sources/local";
import type { FileSource, SourceId } from "./types";

/**
 * Registry sumber file. Urutan = urutan di menu. Sumber baru (kamera, Drive) cukup
 * ditambahkan ke daftar ini; komponen tidak perlu percabangan per sumber.
 */
const registry: FileSource[] = [driveSource, localSource, cameraSource];

export function registerSource(source: FileSource, index = registry.length): void {
  const existing = registry.findIndex((item) => item.id === source.id);
  if (existing >= 0) registry.splice(existing, 1);
  registry.splice(Math.min(index, registry.length), 0, source);
}

export function availableSources(only?: readonly SourceId[]): FileSource[] {
  return registry.filter((source) => (!only || only.includes(source.id)) && source.available());
}
