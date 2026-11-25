import * as React from "react";

/**
 * Elemen bawaan yang dibungkus supaya `<button>` mentah hanya ada di `components/ui` (works-design.md §8 dan Lampiran A A4, lint 14b.6e).
 *
 * `UnstyledButton` dipakai untuk permukaan klik yang bukan tombol standar (baris daftar, chip, kartu yang bisa diklik, tab) dan gayanya
 * milik pemanggil. Tombol standar tetap memakai `Button`/`IconButton`. Sengaja tanpa bawaan `type` supaya perilaku `<form>` tidak berubah
 * saat dipindahkan dari `<button>` mentah. Menu pilihan memakai `Select`/`Combobox` (tidak ada `<select>` bawaan lagi, 14b.17g).
 */
export const UnstyledButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>((props, ref) => (
  <button ref={ref} {...props} />
));
UnstyledButton.displayName = "UnstyledButton";
