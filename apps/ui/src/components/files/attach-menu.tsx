import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { notify } from "@/lib/notify";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CameraCaptureHost } from "@/components/files/camera-capture-dialog";
import { attachTriggerKind } from "@/lib/files/attach-modes";
import { ensureGoogleStatus, getGoogleStatusVersion, subscribeGoogleStatus } from "@/lib/files/google/status";
import { availableSources } from "@/lib/files/sources";
import { FILE_ERROR_TEXT, FileSourceError, type FileSource, type SourceId } from "@/lib/files/types";
import { UnstyledButton } from "@/components/ui/unstyled";

export type AttachMode = {
  id: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  checked: boolean;
  disabled?: boolean;
  onToggle: (next: boolean) => void;
};

/**
 * Tombol lampiran berbasis registry sumber file. Satu sumber tersedia => klik langsung membuka
 * sumber itu (tanpa menu satu item); lebih dari satu => menu. Komponen ini tidak tahu apa pun soal
 * chat: hasilnya hanya diserahkan ke `onFiles`, validasi tetap di konsumen.
 */
export function AttachMenu({
  onFiles,
  accept,
  maxFiles,
  only,
  disabled,
  className,
  label,
  title,
  describedBy,
  modes,
  modeSectionLabel,
  children,
}: {
  onFiles: (files: File[]) => void;
  accept?: string;
  maxFiles?: number;
  /** Batasi sumber yang ditampilkan (mis. hanya local). */
  only?: readonly SourceId[];
  disabled?: boolean;
  className?: string;
  label: string;
  title?: string;
  describedBy?: string;
  /** Mode opsional yang tampil di menu lampiran tanpa mengubah konsumen lama. */
  modes?: readonly AttachMode[];
  modeSectionLabel?: string;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  // Drive muncul hanya bila Google/Drive dikonfigurasi: muat status sekali dan render ulang saat berubah.
  useSyncExternalStore(subscribeGoogleStatus, getGoogleStatusVersion);
  useEffect(() => {
    ensureGoogleStatus();
  }, []);
  const sources = availableSources(only);

  const run = (source: FileSource) => {
    if (busy) return;
    setBusy(true);
    // `pick` dipanggil SINKRON dari handler klik (izin popup/kamera butuh gestur pengguna).
    source
      .pick({
        accept,
        multiple: true,
        maxFiles,
        onSkipped: (name, error) =>
          notify.error(`${name}: ${FILE_ERROR_TEXT[error.code]}`),
      })
      .then((files) => {
        if (files.length) onFiles(files);
      })
      .catch((error: unknown) => {
        if (error instanceof FileSourceError) {
          if (error.code !== "cancelled") {
            notify.error(FILE_ERROR_TEXT[error.code]);
          }
          return;
        }
        console.error("[attach-menu]", error);
        notify.error("This file source is not available on this device or browser.");
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const modeCount = modes?.length ?? 0;
  const triggerKind = attachTriggerKind(sources.length, modeCount);
  if (triggerKind === "none") return null;

  const trigger = (onClick?: () => void) => (
    <UnstyledButton
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      aria-label={label}
      aria-describedby={describedBy}
      title={title}
      data-hit
      className={className}
    >
      {children}
    </UnstyledButton>
  );

  // Host dialog kamera dipasang bersama menu agar sumber `camera` selalu punya tempat tampil.
  const host = sources.some((source) => source.id === "camera") ? <CameraCaptureHost /> : null;

  // Tanpa mode, pertahankan jalur dan markup lama agar konsumen Tools tetap identik.
  if (triggerKind === "direct") {
    return (
      <>
        {host}
        {trigger(() => run(sources[0]))}
      </>
    );
  }

  return (
    <>
      {host}
      <DropdownMenu onOpenChange={(open) => open && sources.forEach((source) => source.preload?.())}>
        <DropdownMenuTrigger asChild disabled={disabled || busy}>
          {trigger()}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="min-w-[200px]">
          {sources.map((source) => (
            <DropdownMenuItem
              key={source.id}
              onSelect={() => run(source)}
              disabled={source.disabled?.({ accept, maxFiles })}
            >
              <source.icon aria-hidden />
              {source.label}
              <ChevronRight className="ml-auto" aria-hidden />
            </DropdownMenuItem>
          ))}
          {modeCount > 0 && sources.length > 0 && <DropdownMenuSeparator />}
          {modeCount > 0 && (
            <DropdownMenuLabel>
              {modeSectionLabel}
            </DropdownMenuLabel>
          )}
          {modes?.map((mode) => {
            const Icon = mode.icon;
            return (
              <DropdownMenuCheckboxItem
                key={mode.id}
                checked={mode.checked}
                disabled={mode.disabled}
                onCheckedChange={(next) => mode.onToggle(Boolean(next))}
                title={mode.hint}
                className="!pl-2 !pr-7 [&>span:first-child]:left-auto [&>span:first-child]:right-2"
              >
                <Icon aria-hidden />
                {mode.label}
              </DropdownMenuCheckboxItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
