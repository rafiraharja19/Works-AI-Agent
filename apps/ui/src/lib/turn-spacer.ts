/**
 * Spacer (minHeight) giliran chat. `alignTurnStart` menaikkan minHeight agar pesan user bisa naik ke atas layar;
 * setelah giliran selesai spacer dikecilkan supaya tidak ada ruang kosong di bawah jawaban terakhir.
 */
export type TurnSpacerInput = {
  /** Tinggi isi tanpa minHeight. */
  naturalHeight: number;
  scrollTop: number;
  clientHeight: number;
  /** Jarak atas konten dari atas area gulir (dalam koordinat gulir). */
  contentOffsetTop: number;
};

/** Bawah layar dalam koordinat konten. */
export const viewBottomOf = (i: Omit<TurnSpacerInput, "naturalHeight">): number =>
  i.scrollTop + i.clientHeight - i.contentOffsetTop;

/** minHeight setelah giliran selesai: tanpa spacer bila isi sudah mengisi layar, selain itu persis sampai bawah layar (tanpa lompatan). */
export function settleTurnMinHeight(i: TurnSpacerInput): number | undefined {
  const viewBottom = viewBottomOf(i);
  return i.naturalHeight >= viewBottom ? undefined : viewBottom;
}

/** Pengguna menggulir ke atas sampai bawah layar di atas isi asli: spacer tidak diperlukan lagi. */
export function shouldDropTurnSpacer(i: TurnSpacerInput): boolean {
  return viewBottomOf(i) < i.naturalHeight;
}
