import { FileSourceError } from "../types";

/** Permintaan buka kamera dari sumber `camera` ke dialog (host) yang sedang terpasang. */
export interface CameraRequest {
  maxShots: number;
  resolve(files: File[]): void;
  reject(error: FileSourceError): void;
}

type Host = (request: CameraRequest) => void;

const hosts: Host[] = [];
let busy = false;

/** Dialog mendaftar saat dipasang; host terbaru yang menang. Mengembalikan fungsi lepas. */
export function registerCameraHost(host: Host): () => void {
  hosts.push(host);
  return () => {
    const index = hosts.indexOf(host);
    if (index >= 0) hosts.splice(index, 1);
  };
}

export function hasCameraHost(): boolean {
  return hosts.length > 0;
}

/** Buka dialog kamera. Dibatalkan => []; tanpa host => unavailable; permintaan ganda => []. */
export function requestCamera(maxShots: number): Promise<File[]> {
  const host = hosts[hosts.length - 1];
  if (!host) return Promise.reject(new FileSourceError("unavailable"));
  if (busy) return Promise.resolve([]);
  busy = true;
  return new Promise<File[]>((resolve, reject) => {
    host({
      maxShots,
      resolve: (files) => {
        busy = false;
        resolve(files);
      },
      reject: (error) => {
        busy = false;
        reject(error);
      },
    });
  });
}
