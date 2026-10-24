/** Ukuran, posisi, dan status maximize jendela utama (14.4-c). Murni: layar dan jendela diberikan pemanggil supaya dapat diuji. */

export const MIN_WINDOW = Object.freeze({ width: 720, height: 500 });
export const DEFAULT_WINDOW = Object.freeze({ width: 1280, height: 860 });
/** Bagian atas jendela (area geser) yang minimal harus terlihat di satu layar agar jendela tidak "hilang". */
const VISIBLE_MIN = Object.freeze({ width: 120, height: 48 });

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);

/** Buang bentuk yang salah; hasil `null` = pakai bawaan. */
export function normalizeWindowState(raw) {
  if (!raw || typeof raw !== "object") return null;
  const { x, y, width, height, maximized } = raw;
  if (!isFiniteNumber(width) || !isFiniteNumber(height)) return null;
  const state = {
    width: Math.max(MIN_WINDOW.width, Math.round(width)),
    height: Math.max(MIN_WINDOW.height, Math.round(height)),
    maximized: maximized === true,
  };
  if (isFiniteNumber(x) && isFiniteNumber(y)) {
    state.x = Math.round(x);
    state.y = Math.round(y);
  }
  return state;
}

/**
 * Opsi `BrowserWindow` dari keadaan tersimpan terhadap layar yang ada sekarang (`workAreas` = `{x,y,width,height}[]`).
 * Posisi dibuang (jendela di tengah) bila tidak cukup terlihat di layar mana pun, misalnya monitor sudah dicabut;
 * ukuran dipangkas agar muat di layar terbesar.
 * @returns {{ width: number, height: number, x?: number, y?: number, maximized: boolean }}
 */
export function resolveWindowBounds(saved, workAreas) {
  const state = normalizeWindowState(saved);
  if (!state || !workAreas.length) return { ...DEFAULT_WINDOW, maximized: false };
  const largest = workAreas.reduce((best, area) => (area.width * area.height > best.width * best.height ? area : best));
  const result = {
    width: Math.min(state.width, Math.max(MIN_WINDOW.width, largest.width)),
    height: Math.min(state.height, Math.max(MIN_WINDOW.height, largest.height)),
    maximized: state.maximized,
  };
  if (state.x !== undefined && state.y !== undefined) {
    const bounds = { x: state.x, y: state.y, width: result.width, height: result.height };
    const visible = workAreas.some((area) => {
      const width = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
      const height = Math.min(bounds.y + VISIBLE_MIN.height, area.y + area.height) - Math.max(bounds.y, area.y);
      return width >= VISIBLE_MIN.width && height >= VISIBLE_MIN.height;
    });
    if (visible) {
      result.x = state.x;
      result.y = state.y;
    }
  }
  return result;
}

/**
 * Apakah keadaan jendela sekarang berbeda dari pembanding (`null` = belum ada, selalu dianggap berubah)? Selisih sampai `tolerance` piksel
 * diabaikan: pembulatan DIP/piksel di skala DPI pecahan membuat ukuran yang terbaca beberapa piksel berbeda dari yang diset.
 */
export function windowChanged(baseline, current, tolerance = 4) {
  if (!baseline) return true;
  if (baseline.maximized !== current.maximized) return true;
  return ["x", "y", "width", "height"].some((key) => Math.abs(baseline[key] - current[key]) > tolerance);
}
