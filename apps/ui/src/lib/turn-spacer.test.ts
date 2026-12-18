import { describe, expect, it } from "vitest";
import { settleTurnMinHeight, shouldDropTurnSpacer, viewBottomOf } from "./turn-spacer";

// Model scroller: scrollHeight = offset + max(natural, minHeight) + 0; posisi akhir = scrollHeight - clientHeight.
const scrollHeight = (offset: number, natural: number, minHeight?: number) =>
  offset + Math.max(natural, minHeight ?? 0);

describe("settleTurnMinHeight", () => {
  const client = 600;
  it("jawaban pendek: spacer = bawah layar, scrollTop tidak berubah (tanpa lompatan)", () => {
    const i = { naturalHeight: 300, scrollTop: 250, clientHeight: client, contentOffsetTop: 0 };
    const min = settleTurnMinHeight(i);
    expect(min).toBe(850);
    // Tinggi gulir sebelum (spacer besar) >= sesudah, dan scrollTop masih valid.
    const after = scrollHeight(0, i.naturalHeight, min);
    expect(after - client - i.scrollTop).toBeGreaterThanOrEqual(0);
  });
  it("jawaban panjang di posisi akhir: spacer dihapus, sisa gulir <= 1px", () => {
    const natural = 2000;
    const scrollTop = natural - client; // di dasar isi
    const i = { naturalHeight: natural, scrollTop, clientHeight: client, contentOffsetTop: 0 };
    const min = settleTurnMinHeight(i);
    expect(min).toBeUndefined();
    expect(scrollHeight(0, natural, min) - client - scrollTop).toBeLessThanOrEqual(1);
  });
  it("memperhitungkan contentOffsetTop", () => {
    const i = { naturalHeight: 500, scrollTop: 100, clientHeight: 600, contentOffsetTop: 40 };
    expect(viewBottomOf(i)).toBe(660);
    expect(settleTurnMinHeight(i)).toBe(660);
  });
});

describe("settleTurnMinHeight: spacer basi", () => {
  it("riwayat dimuat dengan spacer sisa: isi sudah sampai bawah layar -> spacer dihapus", () => {
    const i = { naturalHeight: 89787, scrollTop: 89092.8, clientHeight: 694, contentOffsetTop: 0 };
    expect(settleTurnMinHeight({ ...i, naturalHeight: viewBottomOf(i) })).toBeUndefined();
  });
});

describe("shouldDropTurnSpacer", () => {
  it("menggulir ke atas sampai bawah layar di atas isi asli", () => {
    const base = { naturalHeight: 800, clientHeight: 600, contentOffsetTop: 0 };
    expect(shouldDropTurnSpacer({ ...base, scrollTop: 300 })).toBe(false); // bawah=900
    expect(shouldDropTurnSpacer({ ...base, scrollTop: 199 })).toBe(true); // bawah=799
  });
});
