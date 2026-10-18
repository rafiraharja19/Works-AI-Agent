/** Model kalkulasi rumus interaktif (Phase 304 backend → 305 klien). Murni data, tanpa React. */

/** nilai_dasar = nilai * factor + offset (mis. °C→K: factor 1, offset 273.15). */
export type CalcUnit = { symbol: string; factor: number; offset: number };

export type CalcVariable = {
  id: string;
  /** LaTeX simbol variabel (tanpa `\htmlData`; UI yang membungkusnya). */
  symbol: string;
  label: string;
  /** Nilai awal dalam satuan dasar; null = hasil hitungan atau diisi pengguna. */
  value: number | null;
  /** Satuan dasar untuk tampilan; null = tanpa satuan. */
  unit: string | null;
  /** Satuan alternatif selain satuan dasar. */
  units: CalcUnit[];
  /** DERET masukan (Calc v2 2b, maks 30 angka) sebagai ganti `value`; hanya sebagai masukan, tidak pernah target. */
  values?: number[];
  /** [baris, kolom] bila `values` adalah MATRIKS (baris demi baris), sisi 1..4. */
  shape?: [number, number];
};

export type CalcEquation = {
  id: string;
  /** id variabel hasil (satu persamaan per target). */
  target: string;
  /** Ekspresi mathjs terbatas dengan id variabel, dalam satuan dasar. */
  expr: string;
  /** LaTeX dengan penanda `@{id}` pada variabel yang bisa diklik. */
  latex: string;
};

/** Skenario pembanding dari model (Gerbang 4): masukan skalar yang diganti (nilai satuan dasar) terhadap nilai awal. */
export type CalcScenario = { id: string; label: string; changes: Array<{ id: string; value: number }> };

export type CalcModel = {
  variables: CalcVariable[];
  equations: CalcEquation[];
  scenarios?: CalcScenario[];
  /** id token `[[val:..]]` yang salah → id variabel sebenarnya (dibuat server dari teks cadangan token). */
  aliases?: Record<string, string>;
};

/** Satuan terpilih per variabel (simbol) + nilai yang ditampilkan dalam satuan itu. */
export type CalcInput = {
  value: number | null;
  unit: string | null;
  /** Hanya untuk variabel berderet: sel kosong = null (status "missing"). */
  values?: Array<number | null>;
};
export type CalcInputs = Record<string, CalcInput>;

export type CalcValueStatus = "ok" | "missing" | "error";
export type CalcResult = {
  status: CalcValueStatus;
  /** Nilai dalam satuan dasar (null bila belum bisa dihitung). */
  base: number | null;
  /** Nilai dalam satuan terpilih, siap ditampilkan. */
  display: number | null;
  /** id variabel masukan yang belum terisi (status "missing"). */
  missing: string[];
};
export type CalcResults = Record<string, CalcResult>;
