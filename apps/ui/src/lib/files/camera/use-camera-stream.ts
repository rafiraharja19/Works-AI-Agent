import { useCallback, useEffect, useRef, useState } from "react";
import type { FileErrorCode } from "../types";

export type CameraStatus = "requesting" | "live" | "error";

export interface CameraStream {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  error: FileErrorCode | null;
  /** Kamera depan/webcam dipratinjau seperti cermin; file hasilnya TIDAK dimirror. */
  mirrored: boolean;
  /** Tombol ganti kamera hanya muncul bila perangkat punya lebih dari satu kamera. */
  canSwitch: boolean;
  switchCamera(): void;
}

function toErrorCode(error: unknown): FileErrorCode {
  const name = (error as { name?: string } | null)?.name;
  return name === "NotAllowedError" || name === "SecurityError" ? "denied" : "unavailable";
}

/**
 * Menyalakan kamera selama komponen terpasang dan MEMATIKAN semua track saat dilepas atau
 * saat ganti kamera. Dipanggil hanya dari komponen yang merender <video> (dialog yang terbuka),
 * jadi getUserMedia tidak pernah jalan sebelum pengguna memilih "Kamera".
 */
export function useCameraStream(): CameraStream {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [deviceId, setDeviceId] = useState<string | undefined>();
  const devicesRef = useRef<string[]>([]);
  const currentRef = useRef<string | undefined>(undefined);
  const [state, setState] = useState<{
    status: CameraStatus;
    error: FileErrorCode | null;
    mirrored: boolean;
    canSwitch: boolean;
  }>({ status: "requesting", error: null, mirrored: true, canSwitch: false });

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    const video = videoRef.current; // elemen <video> stabil selama dialog terbuka
    setState((previous) => ({ ...previous, status: "requesting", error: null }));

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        const settings = stream.getVideoTracks()[0]?.getSettings() ?? {};
        currentRef.current = settings.deviceId;
        // Daftar perangkat baru berisi ID penuh setelah izin diberikan.
        const all = await navigator.mediaDevices.enumerateDevices();
        devicesRef.current = all.filter((d) => d.kind === "videoinput").map((d) => d.deviceId);
        if (cancelled) return;
        setState({
          status: "live",
          error: null,
          mirrored: settings.facingMode !== "environment",
          canSwitch: devicesRef.current.length > 1,
        });
      } catch (error) {
        if (!cancelled) {
          setState((previous) => ({ ...previous, status: "error", error: toErrorCode(error) }));
        }
      }
    })();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
  }, [deviceId]);

  const switchCamera = useCallback(() => {
    const ids = devicesRef.current;
    if (ids.length < 2) return;
    const next = ids[(ids.indexOf(currentRef.current ?? "") + 1) % ids.length];
    setDeviceId(next);
  }, []);

  return { videoRef, ...state, switchCamera };
}
