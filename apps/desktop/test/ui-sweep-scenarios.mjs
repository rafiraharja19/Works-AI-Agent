/**
 * Skenario sapuan UI (14b.T, K11). Setiap skenario menyebut percakapan seed (judul), tinggi viewport, tingkat, selektor yang WAJIB ada
 * (cocok 0 elemen = kegagalan `missing-selector`), dan fungsi `check` yang berjalan di halaman lalu mengembalikan daftar kegagalan `{kind, detail}`.
 * Semua pengukuran memakai Chromium nyata (Electron); jsdom tidak dipakai untuk layout.
 */

/** Dipasang sekali per halaman; mengembalikan fungsi ukur yang dipakai skenario. */
export const PAGE_HELPERS = `(() => {
  const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const label = (el) => el.getAttribute("aria-label") || el.textContent.trim().slice(0, 30) || el.tagName.toLowerCase();
  window.__sweep = {
    visible,
    /** Uji hit 5 titik (tengah + 4 titik di dalam 30%) untuk setiap [data-hit] yang terlihat; kembalikan yang gagal. */
    hitTest(root = document) {
      const failures = [];
      for (const el of root.querySelectorAll("[data-hit]")) {
        if (!visible(el) || el.disabled) continue; // tombol nonaktif memang tidak menerima klik
        const r = el.getBoundingClientRect();
        // Elemen di dalam area gulir yang sedang di luar bagian terlihat bukan sasaran uji (pengguna menggulir ke sana); yang terlihat wajib terjangkau.
        const scroller = el.closest("[data-page-scroll]");
        const area = scroller ? scroller.getBoundingClientRect() : null;
        if (area && (r.bottom <= area.top || r.top >= area.bottom || r.right <= area.left || r.left >= area.right)) continue;
        const points = [[0.5, 0.5], [0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]].map(([fx, fy]) => [r.left + r.width * fx, r.top + r.height * fy]);
        let ok = 0, offscreen = 0, clipped = 0, cover = "";
        for (const [x, y] of points) {
          if (area && (x < area.left || x >= area.right || y < area.top || y >= area.bottom)) { clipped++; continue; } // bagian yang terpotong area gulir tidak terlihat
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) { offscreen++; continue; }
          const top = document.elementFromPoint(x, y);
          if (top && (el === top || el.contains(top))) ok++;
          else if (!cover && top) cover = top.tagName.toLowerCase() + "." + String(top.className).slice(0, 70);
        }
        if (ok < points.length - clipped) failures.push({ label: label(el), ok, total: points.length - clipped, offscreen, cover });
      }
      return failures;
    },
    column() {
      const el = document.querySelector("[data-chat-column]");
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), viewport: innerWidth };
    },
    a11y() {
      const named = (el) => el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title") || el.textContent.trim() || el.querySelector("img[alt]:not([alt=''])");
      const buttons = [...document.querySelectorAll("button, a[href], [role=button]")].filter(visible).filter((el) => !named(el)).length;
      const inputs = [...document.querySelectorAll("input:not([type=hidden]), textarea, select")].filter(visible).filter((el) => !(el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || (el.id && document.querySelector('label[for="' + el.id + '"]')) || el.closest("label"))).length;
      const ids = {}; document.querySelectorAll("[id]").forEach((el) => { ids[el.id] = (ids[el.id] || 0) + 1; });
      const duplicateIds = Object.values(ids).filter((n) => n > 1).length;
      const imgNoAlt = [...document.querySelectorAll("img")].filter((el) => !el.hasAttribute("alt")).length;
      return { buttonsWithoutName: buttons, inputsWithoutLabel: inputs, duplicateIds, imagesWithoutAlt: imgNoAlt, h1: document.querySelectorAll("h1").length };
    },
  };
  return true;
})()`;

const ASK_TITLES = [
  "persetujuan kode", "persetujuan shell panjang", "persetujuan path panjang", "persetujuan diff", "pilihan tunggal",
  "pilihan ganda", "ranking", "teks bebas", "multi-langkah", "Plan panjang",
].map((name) => `AskUser · ${name}`);

const QUICK_HEIGHTS = [800];

function askCard(title) {
  return {
    name: `ask-card:${title.replace("AskUser · ", "")}`,
    title,
    heights: [600, 800],
    quickWidths: [720, 1280, 1920],
    tiers: ["quick", "full"],
    required: ["[data-question-card]", "[data-options]"],
    prepare: `(async () => {
      const card = document.querySelector("[data-question-card]");
      card?.scrollIntoView({ block: "nearest" });
      const hits = card ? [...card.querySelectorAll("[data-hit]")] : [];
      hits[hits.length - 1]?.scrollIntoView({ block: "nearest" });
      await new Promise((resolve) => setTimeout(resolve, 150));
      return true;
    })()`,
    check: `(() => {
      const out = [];
      const card = document.querySelector("[data-question-card]");
      const options = card?.querySelector("[data-options]");
      if (card) {
        const cardBox = card.getBoundingClientRect();
        out.push({ kind: "metric", detail: { cardRatio: +(cardBox.height / innerHeight).toFixed(2), optionsHeight: Math.round(options?.getBoundingClientRect().height ?? 0) } });
        if (options && options.getBoundingClientRect().height < 40) out.push({ kind: "options-collapsed", detail: "tinggi area opsi " + Math.round(options.getBoundingClientRect().height) + " px" });
        const hits = window.__sweep.hitTest(card);
        if (hits.length) out.push({ kind: "card-hit", detail: hits });
      }
      return out;
    })()`,
  };
}

export const SCENARIOS = [
  { name: "smoke", route: "#/chat", heights: QUICK_HEIGHTS, tiers: ["quick", "full"], required: [], check: "[]" },
  {
    name: "chat-explain",
    title: "I9 · Explain tanpa kartu",
    heights: QUICK_HEIGHTS,
    tiers: ["quick", "full"],
    required: ["[data-chat-column]"],
    check: `(() => [])()`,
  },
  {
    name: "dock",
    title: "Audit · ASCII diagram",
    heights: [500, 600, 800, 1080],
    tiers: ["quick", "full"],
    required: ["[data-chat-column]", "form button[type=submit], form button[aria-label]"],
    // Kontrol di tepi bawah thread harus bisa dijangkau setelah digulir ke dasar: dock mengalir, tidak menimpa area gulir (I7.1).
    prepare: `(async () => { const el = document.querySelector("[data-page-scroll]"); if (el) el.scrollTop = el.scrollHeight; await new Promise((r) => setTimeout(r, 250)); return true; })()`,
    check: `(() => { const hits = window.__sweep.hitTest(); return hits.length ? [{ kind: "dock-hit", detail: hits }] : []; })()`,
  },
  {
    // 14b.5c (M6.1): Session rail terbuka tidak boleh menggeser kolom keluar viewport atau menimpa isinya.
    name: "files-open",
    title: "Audit · ASCII diagram",
    heights: QUICK_HEIGHTS,
    tiers: ["quick", "full"],
    required: ["[data-chat-column]", "[data-rail-toggle]"],
    prepare: `(async () => {
      const toggle = document.querySelector("[data-rail-toggle]");
      if (toggle && toggle.getAttribute("aria-pressed") !== "true") toggle.click();
      await new Promise((resolve) => setTimeout(resolve, 450));
      return true;
    })()`,
    check: `(() => {
      const out = [];
      const rail = document.querySelector("[data-session-rail]");
      if (!rail) return [{ kind: "rail-missing", detail: "rail tidak terbuka setelah toggle" }];
      const col = window.__sweep.column();
      if (col && (col.left < 0 || col.right > col.viewport)) out.push({ kind: "column-outside", detail: col });
      const railLeft = rail.getBoundingClientRect().left;
      if (rail.hasAttribute("data-docked")) {
        if (col && col.right > railLeft + 1) out.push({ kind: "rail-overlap", detail: { columnRight: col.right, railLeft } });
        const hits = window.__sweep.hitTest().filter((h) => /attach|copy|regenerate|retry|edit/i.test(h.label));
        if (hits.length) out.push({ kind: "message-hit", detail: hits });
      }
      // Pilihan rail diingat di localStorage: kembalikan ke tertutup agar skenario berikutnya tidak tertutup scrim.
      if (document.querySelector("[data-rail-toggle]")?.getAttribute("aria-pressed") === "true") document.querySelector("[data-rail-toggle]").click();
      return out;
    })()`,
  },
  {
    name: "dock-question",
    title: "I9 · repro crash",
    heights: [500, 600, 800, 1080],
    tiers: ["quick", "full"],
    required: ["[data-question-card]"],
    prepare: `(async () => {
      const card = document.querySelector("[data-question-card]");
      card?.scrollIntoView({ block: "nearest" });
      const hits = card ? [...card.querySelectorAll("[data-hit]")] : [];
      hits[hits.length - 1]?.scrollIntoView({ block: "nearest" });
      await new Promise((resolve) => setTimeout(resolve, 150));
      return true;
    })()`,
    check: `(() => { const hits = window.__sweep.hitTest(); return hits.length ? [{ kind: "dock-hit", detail: hits }] : []; })()`,
  },
  ...["W1 Data", "W2 Belajar", "W3 Media", "W4 Kode dan diagram", "W5 Web-app", "W6 Markdown"].map((key) => ({
    name: `widget:${key.slice(0, 2)}`,
    title: `Widget · ${key}`,
    heights: QUICK_HEIGHTS,
    tiers: ["full"],
    required: ["[data-chat-column]"],
    check: `(() => {
      const column = document.querySelector("[data-chat-column]");
      const out = [];
      if (column && column.scrollWidth > column.clientWidth + 1) out.push({ kind: "column-overflow", detail: column.scrollWidth + " > " + column.clientWidth });
      return out;
    })()`,
  })),
  {
    name: "long-300",
    title: "Perf · 300 pesan",
    heights: QUICK_HEIGHTS,
    tiers: ["full"],
    required: ["[data-chat-column]"],
    check: `(() => [{ kind: "metric", detail: { domNodes: document.querySelectorAll("*").length } }])()`,
  },
  ...ASK_TITLES.map(askCard),
];

/** Matriks lebar per tingkat (K11): cepat = titik kunci; penuh = 600–2400 langkah 40. */
export function widthsFor(tier) {
  if (tier === "full") {
    const widths = [];
    for (let width = 600; width <= 2400; width += 40) widths.push(width);
    return widths;
  }
  const band = [];
  for (let width = 1488; width <= 1712; width += 40) band.push(width);
  return [...new Set([600, 720, 1024, 1280, ...band, 1920, 2400])].sort((a, b) => a - b);
}
