import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, SwitchCamera, X } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { captureFrame } from "@/lib/files/camera/capture-frame";
import { registerCameraHost, type CameraRequest } from "@/lib/files/camera/controller";
import { useCameraStream } from "@/lib/files/camera/use-camera-stream";
import { FileSourceError, type FileErrorCode } from "@/lib/files/types";
import { useI18n } from "@/lib/i18n";
import { UnstyledButton } from "@/components/ui/unstyled";

interface Shot {
  file: File;
  previewUrl: string;
}

function CameraView({
  maxShots,
  onDone,
  onCancel,
  onError,
}: {
  maxShots: number;
  onDone: (files: File[]) => void;
  onCancel: () => void;
  onError: (code: FileErrorCode) => void;
}) {
  const { t } = useI18n();
  const camera = useCameraStream();
  const [shots, setShots] = useState<Shot[]>([]);
  const [capturing, setCapturing] = useState(false);
  const shotsRef = useRef<Shot[]>([]);
  shotsRef.current = shots;
  const sequenceRef = useRef(0);

  // Gagal menyalakan kamera => tutup dialog dan lapor ke pemanggil (toast seragam di AttachMenu).
  useEffect(() => {
    if (camera.status === "error" && camera.error) onError(camera.error);
  }, [camera.status, camera.error, onError]);

  // Bebaskan URL pratinjau saat dialog ditutup.
  useEffect(
    () => () => shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.previewUrl)),
    [],
  );

  const full = shots.length >= maxShots;
  const shutterDisabled = camera.status !== "live" || full || capturing;

  const takePhoto = async () => {
    const video = camera.videoRef.current;
    if (!video || shutterDisabled) return;
    setCapturing(true);
    try {
      // Urutan naik terus (bukan jumlah foto) supaya nama tetap unik setelah ada foto yang dihapus.
      sequenceRef.current += 1;
      const file = await captureFrame(video, { sequence: sequenceRef.current });
      // URL dibuat di luar updater: updater harus murni (StrictMode menjalankannya dua kali).
      const shot = { file, previewUrl: URL.createObjectURL(file) };
      setShots((previous) => [...previous, shot]);
    } catch {
      toast.error(t("camera.captureFailed"));
    } finally {
      setCapturing(false);
    }
  };

  const removeShot = (index: number) => {
    const removed = shotsRef.current[index];
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    setShots((previous) => previous.filter((_, i) => i !== index));
  };

  return (
    <>
      <DialogTitle>{t("camera.title")}</DialogTitle>
      <DialogDescription>{t("camera.description", { n: maxShots })}</DialogDescription>

      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-scrim">
        <video
          ref={camera.videoRef}
          autoPlay
          playsInline
          muted
          aria-label={t("camera.preview")}
          className={`h-full w-full object-cover ${camera.mirrored ? "-scale-x-100" : ""}`}
        />
        {camera.status === "requesting" && (
          <div
            role="status"
            className="absolute inset-0 flex items-center justify-center gap-2 text-body text-white"
          >
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            {t("camera.starting")}
          </div>
        )}
        {camera.canSwitch && (
          <UnstyledButton
            type="button"
            onClick={camera.switchCamera}
            aria-label={t("camera.switch")}
            className="absolute right-2 top-2 flex size-9 items-center justify-center rounded-full bg-scrim/50 text-white transition-colors hover:bg-scrim/70 focus-visible:outline-2 focus-visible:outline-white"
          >
            <SwitchCamera className="size-4" aria-hidden />
          </UnstyledButton>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <p role="status" aria-live="polite" className="min-w-16 text-footnote text-muted-foreground">
          {full
            ? t("camera.limitReached")
            : t("camera.counter", { n: shots.length, max: maxShots })}
        </p>
        <UnstyledButton
          type="button"
          onClick={() => void takePhoto()}
          disabled={shutterDisabled}
          aria-label={t("camera.capture")}
          className="flex size-14 items-center justify-center rounded-full border-4 border-foreground/80 bg-foreground/10 text-foreground transition-colors hover:bg-foreground/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Camera className="size-6" aria-hidden />
        </UnstyledButton>
        <span className="min-w-16" aria-hidden />
      </div>

      {shots.length > 0 && (
        <ul className="flex gap-2 overflow-x-auto pb-1" aria-label={t("camera.shots")}>
          {shots.map((shot, index) => (
            <li key={shot.previewUrl} className="relative shrink-0">
              <img
                src={shot.previewUrl}
                alt={t("camera.shotAlt", { n: index + 1 })}
                className="size-16 rounded-lg object-cover"
              />
              <UnstyledButton
                type="button"
                onClick={() => removeShot(index)}
                aria-label={t("camera.removeShot", { n: index + 1 })}
                className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-foreground text-background"
              >
                <X className="icon-sm" aria-hidden />
              </UnstyledButton>
            </li>
          ))}
        </ul>
      )}

      <DialogFooter className="gap-2 sm:gap-2">
        <UnstyledButton
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-border px-4 py-2 text-body transition-colors hover:bg-surface-2"
        >
          {t("camera.cancel")}
        </UnstyledButton>
        <UnstyledButton
          type="button"
          onClick={() => onDone(shots.map((shot) => shot.file))}
          disabled={shots.length === 0}
          className="rounded-lg bg-primary px-4 py-2 text-body font-semibold text-primary-foreground transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t("camera.done", { n: shots.length })}
        </UnstyledButton>
      </DialogFooter>
    </>
  );
}

/**
 * Host dialog kamera. Dipasang oleh AttachMenu; mendaftar ke controller dan menampilkan dialog
 * hanya selama ada permintaan aktif. Menutup dialog (X/Esc/Batal) = batal (hasil `[]`).
 */
export function CameraCaptureHost() {
  const [request, setRequest] = useState<CameraRequest | null>(null);

  useEffect(() => registerCameraHost(setRequest), []);

  if (!request) return null;

  const finish = (files: File[]) => {
    request.resolve(files);
    setRequest(null);
  };
  const fail = (code: FileErrorCode) => {
    request.reject(new FileSourceError(code));
    setRequest(null);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && finish([])}>
      <DialogContent className="max-w-md">
        <CameraView
          maxShots={request.maxShots}
          onDone={finish}
          onCancel={() => finish([])}
          onError={fail}
        />
      </DialogContent>
    </Dialog>
  );
}
