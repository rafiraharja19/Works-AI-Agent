import { useState, type ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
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
import { availableSources } from "@/lib/files/sources";
import { FileSourceError, type FileSource, type SourceId } from "@/lib/files/types";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { UnstyledButton } from "@/components/ui/unstyled";

const PROGRESS_TOAST = "files-source-progress";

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
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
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
        onProgress: (done, total) => {
          if (done >= total) toast.dismiss(PROGRESS_TOAST);
          else toast.loading(t("files.progress", { n: done + 1, total }), { id: PROGRESS_TOAST });
        },
        onSkipped: (name, error) =>
          toast.error(`${name}: ${t(`files.error.${error.code}` as TranslationKey)}`),
      })
      .then((files) => {
        if (files.length) onFiles(files);
      })
      .catch((error: unknown) => {
        if (error instanceof FileSourceError) {
          if (error.code !== "cancelled") {
            toast.error(t(`files.error.${error.code}` as TranslationKey));
          }
          return;
        }
        console.error("[attach-menu]", error);
        toast.error(t("files.error.unavailable"));
      })
      .finally(() => {
        toast.dismiss(PROGRESS_TOAST);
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
        <DropdownMenuContent align="start" side="top" className="min-w-64 rounded-xl p-1.5">
          {sources.map((source) => (
            <DropdownMenuItem
              key={source.id}
              onSelect={() => run(source)}
              disabled={source.disabled?.({ accept, maxFiles })}
              className="gap-3 px-3 py-3 text-body"
            >
              <source.icon aria-hidden className="size-5 shrink-0" />
              {t(source.labelKey)}
              <ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden />
            </DropdownMenuItem>
          ))}
          {modeCount > 0 && sources.length > 0 && <DropdownMenuSeparator />}
          {modeCount > 0 && (
            <DropdownMenuLabel className="px-3 py-2 text-footnote text-muted-foreground">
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
                className="gap-3 px-3 py-3 text-body !pl-3 !pr-10 [&>span:first-child]:left-auto [&>span:first-child]:right-3"
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                {mode.label}
              </DropdownMenuCheckboxItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
