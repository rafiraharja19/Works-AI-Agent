import { createContext, useContext } from "react";
import type { CompiledModel } from "./engine.ts";
import type { CalcInputs, CalcModel, CalcResults } from "./types.ts";
import type { CalcStatus } from "./tokens.ts";

/** Satu skenario (Gerbang 4): masukan + hasil tersendiri. Indeks 0 selalu skenario awal dari model. */
export type CalcScenarioView = {
  key: string;
  /** null = skenario awal (UI memberi nama); selain itu nama dari model atau "Skenario B" untuk buatan pengguna. */
  label: string | null;
  /** true bila dibuat pengguna (bisa dihapus). */
  custom: boolean;
  inputs: CalcInputs;
  results: CalcResults;
};

/** State rumus interaktif untuk SATU jawaban (disediakan `ChatCalcScope`). */
export type CalcContextValue = {
  status: CalcStatus;
  model: CalcModel | null;
  compiled: CompiledModel | null;
  inputs: CalcInputs;
  results: CalcResults;
  /** true bila pengguna sudah mengubah nilai/satuan dari awal. */
  dirty: boolean;
  setValue: (id: string, value: number | null) => void;
  setUnit: (id: string, symbol: string) => void;
  /** Ganti seluruh deret masukan (sel kosong = null). */
  setSeries: (id: string, values: Array<number | null>) => void;
  /** Kembalikan SEMUA nilai/satuan/skenario buatan ke keadaan awal model. */
  reset: () => void;
  /** Skenario yang ada (awal, dari model, buatan pengguna); `inputs`/`results` di atas = milik skenario aktif. */
  scenarios: CalcScenarioView[];
  activeScenario: number;
  selectScenario: (index: number) => void;
  /** Salin masukan skenario aktif menjadi skenario baru (maks MAX_SCENARIO_TABS tab) dan aktifkan. */
  addScenario: () => void;
  removeScenario: (index: number) => void;
};

export const CalcContext = createContext<CalcContextValue | null>(null);

export function useCalc(): CalcContextValue | null {
  return useContext(CalcContext);
}
