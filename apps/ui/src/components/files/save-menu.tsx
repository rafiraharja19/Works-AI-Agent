import { cloneElement, type ReactElement } from "react";
import { useSaveFile } from "@/lib/files/use-save-file";
import { UnstyledButton } from "@/components/ui/unstyled";

type TriggerProps = { onClick?: () => void; disabled?: boolean };

/**
 * Pembungkus tombol "simpan": klik mengunduh berkas ke komputer. `children` menerima status `busy` dan harus
 * mengembalikan SATU elemen tombol (IconButton atau <UnstyledButton>); tampilan tombol tetap milik pemanggil.
 * `getBlob` malas: export baru jalan saat dipilih.
 */
export function SaveMenu({
  getBlob,
  name,
  disabled,
  children,
}: {
  getBlob: () => Promise<Blob>;
  name: string;
  disabled?: boolean;
  children: (state: { busy: boolean }) => ReactElement<TriggerProps>;
}) {
  const { busy, save } = useSaveFile();
  return cloneElement(children({ busy }), {
    onClick: () => void save(getBlob, name, "local"),
    disabled: disabled || busy,
  });
}
