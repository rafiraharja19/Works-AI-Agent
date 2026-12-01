import { cloneElement, type ReactElement, type ReactNode } from "react";
import { Download, FolderOpen } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemText,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSaveFile } from "@/lib/files/use-save-file";
import { GoogleDriveIcon } from "./google-drive-icon";

type TriggerProps = { onClick?: () => void; disabled?: boolean };

type SaveSource = {
  /** Malas: export baru jalan saat dipilih. */
  getBlob: () => Promise<Blob>;
  name: string;
  /** Dipanggil hanya setelah simpan lokal atau Drive berhasil. */
  onSaved?: () => void;
};

/**
 * Item menu "simpan" bersama: Download (lokal), Save to Google Drive (subteks folder tujuan), Change
 * destination folder…. Tanpa Drive terkonfigurasi hanya satu item Download. `label` (mis. "PDF") membuat
 * satu varian format: tanpa Drive item biasa, dengan Drive submenu berisi tiga item itu.
 * Dipakai di dalam `DropdownMenuContent` mana pun; `SaveMenu` memakainya untuk tombol sendiri.
 */
export function SaveMenuItems({ getBlob, name, label, onSaved }: SaveSource & { label?: string }) {
  const { busy, save, folder, driveReady, changeFolder } = useSaveFile();
  const run = (sink: "local" | "drive") => {
    void save(getBlob, name, sink).then((ok) => {
      if (ok) onSaved?.();
    });
  };
  const download = () => run("local");

  if (!driveReady) {
    return (
      <DropdownMenuItem disabled={busy} onSelect={download}>
        <Download aria-hidden />
        {label ?? "Download"}
      </DropdownMenuItem>
    );
  }
  const entries: ReactNode = (
    <>
      <DropdownMenuItem disabled={busy} onSelect={download}>
        <Download aria-hidden />
        Download
      </DropdownMenuItem>
      <DropdownMenuItem disabled={busy} onSelect={() => run("drive")}>
        <GoogleDriveIcon className="icon-sm" aria-hidden />
        <DropdownMenuItemText description={folder?.name ?? "My Drive"}>Save to Google Drive</DropdownMenuItemText>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => void changeFolder()}>
        <FolderOpen aria-hidden />
        Change destination folder…
      </DropdownMenuItem>
    </>
  );
  if (!label) return entries;
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>{label}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>{entries}</DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/**
 * Pembungkus tombol "simpan". Tanpa Drive terkonfigurasi klik langsung mengunduh; dengan Drive klik membuka
 * menu (Download, Save to Google Drive, Change destination folder…). `children` menerima status `busy` dan
 * harus mengembalikan SATU elemen tombol (IconButton atau <UnstyledButton>); tampilan tombol milik pemanggil.
 */
export function SaveMenu({
  getBlob,
  name,
  disabled,
  onSaved,
  children,
}: SaveSource & {
  disabled?: boolean;
  children: (state: { busy: boolean }) => ReactElement<TriggerProps>;
}) {
  const { busy, save, driveReady } = useSaveFile();
  if (!driveReady) {
    return cloneElement(children({ busy }), {
      onClick: () =>
        void save(getBlob, name, "local").then((ok) => {
          if (ok) onSaved?.();
        }),
      disabled: disabled || busy,
    });
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{cloneElement(children({ busy }), { disabled: disabled || busy })}</DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <SaveMenuItems getBlob={getBlob} name={name} onSaved={onSaved} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
