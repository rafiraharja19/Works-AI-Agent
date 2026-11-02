import * as React from "react";

/**
 * Elemen bawaan yang dibungkus supaya `<button>` dan `<select>` mentah hanya ada di `components/ui` (apple-design.md §4, lint 14b.6e).
 *
 * `UnstyledButton` dipakai untuk permukaan klik yang bukan tombol standar (baris daftar, chip, kartu yang bisa diklik, tab) dan gayanya
 * milik pemanggil. Tombol standar tetap memakai `Button`/`IconButton`. Sengaja tanpa bawaan `type` supaya perilaku `<form>` tidak berubah
 * saat dipindahkan dari `<button>` mentah. `NativeSelect` membungkus `<select>` asli untuk keperluan yang tidak butuh popover (`Select`/`Combobox`).
 */
export const UnstyledButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>((props, ref) => (
  <button ref={ref} {...props} />
));
UnstyledButton.displayName = "UnstyledButton";

export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>((props, ref) => (
  <select ref={ref} {...props} />
));
NativeSelect.displayName = "NativeSelect";
