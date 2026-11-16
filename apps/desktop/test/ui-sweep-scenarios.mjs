/**
 * Skenario sapuan UI (14b.T, K11). Setiap skenario menyebut percakapan seed (judul), tinggi viewport, tingkat, selektor yang WAJIB ada
 * (cocok 0 elemen = kegagalan `missing-selector`), dan fungsi `check` yang berjalan di halaman lalu mengembalikan daftar kegagalan `{kind, detail}`.
 * Semua pengukuran memakai Chromium nyata (Electron); jsdom tidak dipakai untuk layout.
 */

import { readFileSync } from "node:fs";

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
    /**
     * 19e: kontras dari warna yang dirender. Warna apa pun (oklab, color-mix, rgb beralfa) dinormalkan ke sRGB lewat canvas:
     * digambar di atas hitam dan putih, alfa = 1 - (putih - hitam)/255, warna = hitam/alfa (presisi alfa kecil terjaga).
     */
    srgb(css) {
      const c = (window.__sweepCanvas ||= document.createElement("canvas").getContext("2d", { willReadFrequently: true }));
      const paint = (base) => { c.clearRect(0, 0, 1, 1); c.fillStyle = base; c.fillRect(0, 0, 1, 1); c.fillStyle = css; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data; };
      const k = paint("#000"), w = paint("#fff");
      const a = Math.min(1, Math.max(0, 1 - (w[0] - k[0] + w[1] - k[1] + w[2] - k[2]) / (3 * 255)));
      return a < 0.001 ? [0, 0, 0, 0] : [k[0] / a, k[1] / a, k[2] / a, a];
    },
    over(top, bottom) {
      const a = top[3] + bottom[3] * (1 - top[3]);
      return a === 0 ? [0, 0, 0, 0] : [0, 1, 2].map((i) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a).concat([a]);
    },
    lum([r, g, b]) { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); },
    ratio(fg, bg) { const x = this.lum(fg), y = this.lum(bg); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); },
    /** Teks dan latar efektif: latar dikomposisikan dari elemen ke leluhur sampai solid (dasar putih), opasitas leluhur ikut mengalikan alfa teks. Latar gambar/gradasi tidak diukur. */
    effective(el) {
      let opacity = 1, bg = [0, 0, 0, 0], animating = false;
      for (let n = el; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (n.getAnimations().some((a) => a.playState !== "idle" && a.effect.getComputedTiming().iterations !== Infinity)) animating = true;
        opacity *= parseFloat(s.opacity);
        if (bg[3] < 0.999) bg = this.over(bg, this.srgb(s.backgroundColor));
      }
      const back = this.over(bg, [255, 255, 255, 1]);
      const fg = this.srgb(getComputedStyle(el).color);
      fg[3] *= opacity;
      return { fg: this.over(fg, back).slice(0, 3), bg: back.slice(0, 3), raw: getComputedStyle(el).color, opacity, animating };
    },
    /** Teks besar (WCAG): >= 24 px, atau >= 18.66 px dan tebal. */
    isLarge(el) { const s = getComputedStyle(el); const px = parseFloat(s.fontSize); return px >= 24 || (px >= 18.66 && parseInt(s.fontWeight, 10) >= 600); },
    /** Teks terlihat dengan rasio di bawah ambang (4.5, atau 3 untuk teks besar). skip = selektor pengecualian dari ui-sweep-known.json. */
    contrastFindings(root, skip, limit = 40) {
      const out = [], seen = new Set();
      let checked = 0, skipped = 0;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.nodeValue.trim()) continue;
        const el = node.parentElement;
        if (!el || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName) || !visible(el) || (skip && el.closest(skip))) continue;
        const range = document.createRange(); range.selectNodeContents(node);
        const rect = range.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        const { fg, bg, raw, opacity, animating } = this.effective(el);
        if (opacity < 0.05) continue; // tak terlihat (mis. aksi yang muncul saat hover)
        if (animating || opacity < 0.999) { skipped++; continue; } // animasi, transisi masuk, atau teks nonaktif beropasitas: warna belum final / dikecualikan aturan §2.2
        checked++;
        const ratio = this.ratio(fg, bg);
        const need = this.isLarge(el) ? 3 : 4.5;
        if (ratio >= need) continue;
        const key = el.tagName + "|" + String(el.className).slice(0, 60) + "|" + raw;
        if (seen.has(key) || out.length >= limit) continue;
        seen.add(key);
        out.push({ el: el.tagName.toLowerCase() + (el.className ? "." + String(el.className).trim().split(" ").slice(0, 3).join(".") : ""), text: node.nodeValue.trim().slice(0, 30), color: raw, ratio: Math.round(ratio * 100) / 100, need });
      }
      return { checked, skipped, findings: out };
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

/** Pengecualian kontras tertulis dan beralasan (ui-sweep-known.json, kind "kontras-pengecualian"): selector + reason wajib. */
const KONTRAS_SKIP = JSON.parse(readFileSync(new URL("./ui-sweep-known.json", import.meta.url), "utf8"))
  .filter((entry) => entry.kind === "kontras-pengecualian")
  .map((entry) => {
    if (!entry.selector || !entry.reason) throw new Error(`pengecualian kontras ${entry.id} wajib punya selector dan reason`);
    return entry.selector;
  })
  .join(", ");

/** Temuan kontras = ukuran (metric) sampai alat stabil dua kali berturut-turut; SWEEP_KONTRAS_GATE=1 menjadikannya kegagalan `kontras-rendah`. */
const kontrasScenario = (name, base) => ({
  name: `kontras-render:${name}`,
  ...base,
  heights: [800],
  quickWidths: [1280],
  tiers: ["kontras"],
  required: [],
  check: `(() => {
    const { checked, skipped, findings } = window.__sweep.contrastFindings(document.body, ${JSON.stringify(KONTRAS_SKIP)});
    if (${process.env.SWEEP_KONTRAS_GATE === "1"}) return findings.length ? [{ kind: "kontras-rendah", detail: findings }] : [];
    return [{ kind: "metric", detail: { kontras: { checked, skipped, findings } } }];
  })()`,
});

/** Uji alat sendiri: elemen uji berrasio diketahui (oklab, color-mix, alfa, komposisi leluhur, opasitas) harus terukur benar; kontras rendah harus dilaporkan. */
const kontrasAlat = {
  name: "kontras-render:alat",
  route: "#/chat",
  heights: [800],
  quickWidths: [1280],
  tiers: ["kontras"],
  required: [],
  check: `(() => {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;z-index:9999";
    document.body.append(host);
    const out = [];
    const measure = (el) => { const { fg, bg } = window.__sweep.effective(el); return window.__sweep.ratio(fg, bg); };
    const expect = (name, got, want) => { if (Math.abs(got - want) > 0.12) out.push({ kind: "alat-kontras-salah", detail: name + ": ukur " + got.toFixed(2) + ", seharusnya " + want }); };
    // oklab(0.5 0 0) = abu netral luminans 0,125: di atas putih 1,05/0,175 = 6,00; 50% hitam di atas putih = 3,95
    for (const [name, css, want] of [
      ["oklab di atas putih", "color:oklab(0.5 0 0);background:#fff", 6.0],
      ["latar oklab", "color:#fff;background:oklab(0.5 0 0)", 6.0],
      ["rgb beralfa", "color:rgba(0,0,0,.5);background:#fff", 3.95],
      ["color-mix beralfa", "color:color-mix(in srgb, #000 50%, transparent);background:#fff", 3.95],
      ["putih di atas hitam", "color:#fff;background:#000", 21],
    ]) {
      const el = document.createElement("span"); el.style.cssText = css; el.textContent = "x"; host.append(el);
      expect(name, measure(el), want);
    }
    const parent = document.createElement("div"); parent.style.background = "#000";
    const child = document.createElement("span"); child.style.cssText = "color:#fff;background:transparent"; child.textContent = "x"; parent.append(child); host.append(parent);
    expect("komposisi leluhur", measure(child), 21);
    const faded = document.createElement("div"); faded.style.cssText = "opacity:.5;background:#fff";
    const t = document.createElement("span"); t.style.color = "#000"; t.textContent = "x"; faded.append(t); host.append(faded);
    expect("opasitas leluhur", measure(t), 3.95);
    const low = document.createElement("p"); low.style.cssText = "color:#bbb;background:#fff"; low.textContent = "kontras rendah"; host.append(low);
    if (!window.__sweep.contrastFindings(host, "").findings.some((f) => f.text === "kontras rendah")) out.push({ kind: "alat-kontras-salah", detail: "elemen berkontras rendah tidak dilaporkan" });
    host.remove();
    return out;
  })()`,
};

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
      // R5 (N14b-63): tabel lebar tidak boleh memunculkan gulir mendatar di area gulir halaman.
      const scroller = document.querySelector("[data-page-scroll]");
      if (scroller && scroller.scrollWidth !== scroller.clientWidth) out.push({ kind: "page-scroll-overflow", detail: scroller.scrollWidth + " != " + scroller.clientWidth });
      // R5 (N14b-62): gambar chat ukuran asli, tanpa potong, tidak diperbesar, rasio tetap.
      for (const img of document.querySelectorAll("img[data-image-block]")) {
        if (!img.naturalWidth) continue;
        const r = { width: img.clientWidth, height: img.clientHeight };
        const fit = getComputedStyle(img).objectFit;
        const ratioOff = Math.abs(r.width / r.height - img.naturalWidth / img.naturalHeight) > 0.02;
        if (fit === "cover" || ratioOff || r.width > img.naturalWidth + 1) out.push({ kind: "image-cropped-or-scaled", detail: { alt: img.alt, fit, shown: [Math.round(r.width), Math.round(r.height)], natural: [img.naturalWidth, img.naturalHeight] } });
      }
      return out;
    })()`,
  })),
  {
    // 14b.10c: panel Side Chat di 4 posisi + Fill + Float. Panel harus di dalam viewport, strip tab memuat 3 tab seed,
    // composer panel terjangkau, dan (selain Fill/overlay/Float) composer utama tetap terjangkau di samping panel.
    name: "side-chat-open",
    title: "Side chat · 3 tab",
    heights: QUICK_HEIGHTS,
    quickWidths: [720, 1280, 1920],
    tiers: ["quick", "full"],
    required: ["[data-chat-column]"],
    check: `(async () => {
      const out = [];
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const KEY = "works.sideChat.layout";
      const apply = (layout) => {
        const value = layout ? JSON.stringify(layout) : null;
        if (value) localStorage.setItem(KEY, value); else localStorage.removeItem(KEY);
        window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue: value }));
      };
      const open = async () => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: ";", ctrlKey: true, bubbles: true }));
        for (let i = 0; i < 20 && !document.querySelector("[data-side-chat-wrapper]"); i++) await wait(100);
      };
      const base = { position: "right", fill: false, width: 380, height: 320, float: { x: 48, y: 64, width: 420, height: 480 } };
      const variants = [
        ["right", base], ["left", { ...base, position: "left" }], ["top", { ...base, position: "top" }],
        ["bottom", { ...base, position: "bottom" }], ["fill", { ...base, fill: true }], ["float", { ...base, position: "float" }],
      ];
      await open();
      if (!document.querySelector("[data-side-chat-wrapper]")) return [{ kind: "panel-missing", detail: "panel tidak terbuka dengan Ctrl+;" }];
      for (const [name, layout] of variants) {
        apply(layout);
        await wait(350);
        const wrapper = document.querySelector("[data-side-chat-wrapper]");
        if (!wrapper) { out.push({ kind: "panel-missing", detail: name }); continue; }
        const mode = document.querySelector("[data-side-chat-layout]")?.getAttribute("data-side-chat-layout");
        const box = wrapper.getBoundingClientRect();
        if (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1) out.push({ kind: "panel-outside", detail: { name, mode, box: [Math.round(box.left), Math.round(box.top), Math.round(box.right), Math.round(box.bottom)], viewport: [innerWidth, innerHeight] } });
        const tabs = wrapper.querySelectorAll("[role=tab]").length;
        if (tabs !== 3) out.push({ kind: "tabs-count", detail: { name, tabs } });
        const own = wrapper.querySelector("[data-composer-input]");
        if (own) {
          own.scrollIntoView({ block: "nearest" });
          const r = own.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (!top || !(own === top || own.contains(top))) out.push({ kind: "panel-composer-hit", detail: { name, mode, cover: top ? top.tagName.toLowerCase() + "." + String(top.className).slice(0, 60) : null } });
        } else out.push({ kind: "panel-composer-missing", detail: name });
        if (mode === "split") {
          const main = [...document.querySelectorAll("[data-composer-input]")].find((el) => !wrapper.contains(el));
          if (main) {
            const r = main.getBoundingClientRect();
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (!top || !(main === top || main.contains(top))) out.push({ kind: "main-composer-hit", detail: { name, cover: top ? top.tagName.toLowerCase() + "." + String(top.className).slice(0, 60) : null } });
            if (r.right > box.left + 1 && r.left < box.right - 1 && r.bottom > box.top + 1 && r.top < box.bottom - 1) out.push({ kind: "main-overlap", detail: name });
          }
        }
        out.push({ kind: "metric", detail: { name, mode, panel: [Math.round(box.width), Math.round(box.height)] } });
      }
      apply(null);
      document.querySelector('[aria-label="Close Side Chat panel"]')?.click();
      await wait(150);
      return out;
    })()`,
  },
  ...[
    { name: "composer-landing", route: "#/chat" },
    { name: "composer-chat", title: "Audit · ASCII diagram" },
  ].map((base) => ({
    // 14b.10a-R: composer dua lapis. Baris kontrol tidak meluap, kontrol lolos uji hit, dan tidak ada pemilih mode di atas composer.
    ...base,
    heights: QUICK_HEIGHTS,
    quickWidths: [600, 720, 1280, 1920],
    tiers: ["quick", "full"],
    required: ["[data-composer-controls]", "[data-composer-input]"],
    check: `(() => {
      const out = [];
      const controls = document.querySelector("[data-composer-controls]");
      const editor = document.querySelector("[data-composer-input]");
      if (controls.scrollWidth > controls.clientWidth + 1) out.push({ kind: "controls-overflow", detail: controls.scrollWidth + " > " + controls.clientWidth });
      if (editor.getBoundingClientRect().bottom > controls.getBoundingClientRect().top + 1) out.push({ kind: "editor-not-above-controls", detail: "area tulis tidak berada di atas baris kontrol" });
      if (!controls.querySelector("[data-mode-picker]")) out.push({ kind: "mode-picker-missing", detail: "pemilih mode tidak ada di baris kontrol" });
      if (document.querySelector("section[aria-label='Work mode']")) out.push({ kind: "mode-bar-leftover", detail: "bar mode lama masih ada di atas composer" });
      const hits = window.__sweep.hitTest(controls).filter((h) => !/Send|Voice/i.test(h.label) || true);
      if (hits.length) out.push({ kind: "composer-hit", detail: hits });
      return out;
    })()`,
  })),
  ...[
    "#/chat", "#/inbox", "#/knowledge", "#/tasks", "#/settings",
    "#/settings?section=approvals", "#/settings?section=models", "#/settings?section=personal", "#/settings?section=plugins", "#/settings?section=subagents", "#/settings?section=desktop",
  ].map((route) => ({
    // 14b.17g (rencana-14b-17 §5 butir 4): kontrol bawaan peramban tidak boleh tampil di layar mana pun. Checkbox primitif memakai
    // <input type="checkbox"> sr-only (1px), jadi hanya yang terlihat nyata (> 4px) yang dihitung.
    name: `kontrol-seragam:${route.replace(/^#\//, "")}`,
    route,
    heights: QUICK_HEIGHTS,
    quickWidths: [1280],
    tiers: ["quick", "full"],
    required: [],
    check: `(() => {
      const out = [];
      const real = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 4 && r.height > 4 && s.visibility !== "hidden" && s.display !== "none"; };
      const selects = [...document.querySelectorAll("select")].filter(real);
      if (selects.length) out.push({ kind: "native-select", detail: selects.length });
      const inputs = [...document.querySelectorAll("input[type=checkbox], input[type=datetime-local], input[type=time], input[type=date], input[type=file]")].filter(real);
      if (inputs.length) out.push({ kind: "native-input", detail: inputs.map((el) => el.type + ":" + (el.getAttribute("aria-label") || el.name || el.id || "")).slice(0, 10) });
      return out;
    })()`,
  })),
  ...[["xs", 12], ["sm", 14], ["md", 16], ["lg", 18]].map(([size, px]) => ({
    // 14b.21b (9.2): Transcript text size. Bubel pesan pengguna dan composer mengikuti ukuran; tombol tidak terpotong.
    name: `text-size:${size}`,
    title: "Audit · ASCII diagram",
    heights: QUICK_HEIGHTS,
    quickWidths: [600, 1280, 2400],
    tiers: ["quick", "full"],
    required: ["[data-user-bubble]", "[data-composer-controls]", "[data-composer-input]"],
    prepare: size === "md" ? "document.documentElement.removeAttribute('data-text-size')" : "document.documentElement.setAttribute('data-text-size', '" + size + "')",
    check: `(() => {
      const out = [];
      const px = (el) => parseFloat(getComputedStyle(el).fontSize);
      const bubble = document.querySelector("[data-user-bubble]");
      if (px(bubble) !== ${px}) out.push({ kind: "bubble-size", detail: px(bubble) + " != ${px}" });
      const input = document.querySelector("[data-composer-input]");
      const ta = input.matches("textarea") ? input : input.querySelector("textarea");
      if (ta && px(ta) !== ${px}) out.push({ kind: "composer-size", detail: px(ta) + " != ${px}" });
      const controls = document.querySelector("[data-composer-controls]");
      if (controls.scrollWidth > controls.clientWidth + 1) out.push({ kind: "controls-overflow", detail: controls.scrollWidth + " > " + controls.clientWidth });
      const clipped = [...document.querySelectorAll("[data-composer-controls] button")].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && b.scrollWidth > b.clientWidth + 1; }).map((b) => b.getAttribute("aria-label") || b.textContent.trim().slice(0, 24));
      if (clipped.length) out.push({ kind: "button-clipped", detail: clipped.slice(0, 5) });
      return out;
    })()`,
  })),
  ...[["small", 0.8125], ["large", 0.9825]].map(([size, bodyRem]) => ({
    // 14b.21b2 (9.3): Interface text size. --text-body berubah, tanpa gulir mendatar, sidebar/toolbar tidak meluap, target klik >= 24 px.
    name: `ui-size:${size}`,
    route: "#/chat",
    heights: QUICK_HEIGHTS,
    quickWidths: [600, 1280, 2400],
    tiers: ["quick", "full"],
    required: [],
    prepare: "document.documentElement.setAttribute('data-ui-size', '" + size + "')",
    check: `(() => {
      const out = [];
      const probe = document.createElement("span");
      probe.className = "text-body";
      document.body.appendChild(probe);
      const px = parseFloat(getComputedStyle(probe).fontSize);
      probe.remove();
      if (Math.abs(px - ${bodyRem} * 16) > 0.5) out.push({ kind: "ui-size-token", detail: px + " != ${bodyRem}rem" });
      const doc = document.documentElement;
      if (doc.scrollWidth > doc.clientWidth + 1) out.push({ kind: "h-scroll", detail: doc.scrollWidth + " > " + doc.clientWidth });
      const over = [...document.querySelectorAll("aside, header, nav")].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "auto" && getComputedStyle(el).overflowX !== "scroll").map((el) => el.tagName + ":" + (el.getAttribute("aria-label") || "") + " " + el.scrollWidth + ">" + el.clientWidth);
      if (over.length) out.push({ kind: "chrome-overflow", detail: over.slice(0, 5) });
      const small = [...document.querySelectorAll("aside button, header button, nav button, aside a, header a")].filter((b) => { const r = b.getBoundingClientRect(); const s = getComputedStyle(b); return r.width > 4 && r.height > 4 && s.visibility !== "hidden" && (r.width < 24 || r.height < 24); }).map((b) => (b.getAttribute("aria-label") || b.textContent.trim().slice(0, 20)) + " " + Math.round(b.getBoundingClientRect().width) + "x" + Math.round(b.getBoundingClientRect().height));
      if (small.length) out.push({ kind: "target-small", detail: small.slice(0, 5) });
      return out;
    })()`,
  })),
  ...[["narrow", 672], ["medium", 768], ["wide", 896]].map(([width, col]) => ({
    // 14b.21c (9.4): Transcript width. Kolom pesan, composer, dock = 672/768/896 px (atau selebar viewport bila lebih sempit), tidak keluar viewport.
    name: `chat-width:${width}`,
    title: "Audit · ASCII diagram",
    heights: QUICK_HEIGHTS,
    quickWidths: [600, 1280, 2400],
    tiers: ["quick", "full"],
    required: ["[data-chat-column]", "[data-composer-controls]"],
    prepare: width === "medium" ? "document.documentElement.removeAttribute('data-chat-width')" : "document.documentElement.setAttribute('data-chat-width', '" + width + "')",
    check: `(() => {
      const out = [];
      const vw = document.documentElement.clientWidth;
      const doc = document.documentElement;
      if (doc.scrollWidth > doc.clientWidth + 1) out.push({ kind: "h-scroll", detail: doc.scrollWidth + " > " + doc.clientWidth });
      for (const [name, el] of [["column", document.querySelector("[data-chat-column]")], ["composer", document.querySelector(".composer-shell")]]) {
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width > ${col} + 1) out.push({ kind: "width-over-token", detail: name + " " + Math.round(r.width) + " > ${col}" });
        if (r.left < -1 || r.right > vw + 1) out.push({ kind: "outside-viewport", detail: name + " " + Math.round(r.left) + ".." + Math.round(r.right) + " of " + vw });
      }
      return out;
    })()`,
  })),
  ...[["11", 11], ["16", 16]].map(([size, px]) => ({
    // 14b.21e (9.6): Code font size. Blok kode memakai --code-font-size (11/16 px), blok lebar tidak melebarkan kolom atau halaman.
    name: `code-size:${size}`,
    title: "Widget · W4 Kode dan diagram",
    heights: QUICK_HEIGHTS,
    quickWidths: [600, 1280],
    tiers: ["quick", "full"],
    required: ["[data-chat-column]", "[data-chat-column] pre"],
    prepare: "document.documentElement.setAttribute('data-code-size', '" + size + "')",
    check: `(() => {
      const out = [];
      const column = document.querySelector("[data-chat-column]");
      const pres = [...column.querySelectorAll("pre")].filter((el) => !el.closest("[data-code-compact]") && !el.hasAttribute("aria-roledescription")).filter((el) => el.getBoundingClientRect().width > 0);
      // diagram ASCII memakai ukuran sendiri (menyusut agar muat); hanya blok kode biasa diukur
      for (const pre of pres.slice(0, 4)) {
        const fs = parseFloat(getComputedStyle(pre).fontSize);
        if (Math.abs(fs - ${px}) > 0.5) out.push({ kind: "code-size", detail: fs + " != ${px}" });
        const cr = column.getBoundingClientRect(), r = pre.getBoundingClientRect();
        if (r.right > cr.right + 1) out.push({ kind: "code-overflow-column", detail: Math.round(r.right) + " > " + Math.round(cr.right) });
      }
      const doc = document.documentElement;
      if (doc.scrollWidth > doc.clientWidth + 1) out.push({ kind: "h-scroll", detail: doc.scrollWidth + " > " + doc.clientWidth });
      return out;
    })()`,
  })),
  ...["reduced", "full"].map((motion) => ({
    // 14b.21d (9.5): Motion. Reduced mematikan animasi walau OS Full (animasi masuk aktivitas, durasi transisi); Full menyalakannya.
    name: `reduced-motion:${motion}`,
    title: "Audit · ASCII diagram",
    heights: QUICK_HEIGHTS,
    quickWidths: [600, 1280],
    tiers: ["quick", "full"],
    required: ["[data-chat-column]"],
    prepare: "document.documentElement.setAttribute('data-motion', '" + motion + "')",
    check: `(() => {
      const out = [];
      const probe = document.createElement("div");
      probe.className = "activity-enter";
      probe.style.transition = "opacity 1s";
      document.body.appendChild(probe);
      const style = getComputedStyle(probe);
      const animated = style.animationName !== "none" && parseFloat(style.animationDuration) > 0.001;
      const transitioned = parseFloat(style.transitionDuration) > 0.001;
      probe.remove();
      const reduced = "${motion}" === "reduced";
      if (reduced && (animated || transitioned)) out.push({ kind: "motion-not-off", detail: style.animationName + " " + style.animationDuration + " / " + style.transitionDuration });
      if (!reduced && (!animated || !transitioned)) out.push({ kind: "motion-not-on", detail: style.animationName + " " + style.animationDuration + " / " + style.transitionDuration });
      const doc = document.documentElement;
      if (doc.scrollWidth > doc.clientWidth + 1) out.push({ kind: "h-scroll", detail: doc.scrollWidth + " > " + doc.clientWidth });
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
  kontrasAlat,
  ...[["chat", { route: "#/chat" }], ["audit-ascii", { title: "Audit · ASCII diagram" }], ["inbox", { route: "#/inbox" }], ["knowledge", { route: "#/knowledge" }], ["tasks", { route: "#/tasks" }], ["settings", { route: "#/settings" }]].map(([name, base]) => kontrasScenario(name, base)),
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
