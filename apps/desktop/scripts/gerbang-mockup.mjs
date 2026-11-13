/**
 * Gerbang kesesuaian mockup (rencana pasca-audit 14b, sub-phase 1.2): screenshot seksi mockup dan Works berdampingan
 * per keadaan, lebar, dan tema. Hasil: pasangan PNG + index.html di folder keluaran sementara (di luar repo).
 *
 *   node scripts/gerbang-mockup.mjs --section kartu-inline --state approval --widths 1280,1712 --themes light,dark [--out <folder>]
 *   node scripts/gerbang-mockup.mjs --list                      daftar seksi + keadaan yang punya skrip langkah
 *   --state all (bawaan)   semua keadaan seksi;   --only mockup|works   hanya satu sisi
 *
 * Mockup: `docs/design/mockup-14b.html` dibuka di Chrome/Edge headless lewat CDP (tanpa dependensi baru; Playwright tidak terpasang),
 * srcdoc iframe seksi dimuat sebagai halaman sendiri pada lebar yang diminta, keadaan dipilih dengan klik tombol mockup.
 * Works: Electron dari kode terkini dengan WORKS_DATA_DIR sementara + seed_ui_audit.py (DB nyata tidak pernah disentuh).
 * Prasyarat Works: `npm run build` di apps/ui dan Python backend. Seksi baru ditambahkan ke SECTIONS oleh sub-phase yang memakainya.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { connectPage, listTargets } from "../test/cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const mockupFile = join(repoRoot, "docs", "design", "mockup-14b.html");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Seksi → keadaan. `mock`: selector tombol di dalam seksi mockup (null = keadaan awal). `works`: langkah di Works, atau null bila
 * belum ada data/UI-nya (sisi Works dilewati dan dicatat di index.html).
 *   title: judul percakapan seed (seed_ui_audit.py); route: hash bila tanpa percakapan; click: ekspresi JS sesudah halaman termuat;
 *   shot: selector elemen yang difoto (bawaan: seluruh viewport).
 */
const GERBANG = "Gerbang · "; // = PREFIX_GERBANG di seed_ui_audit.py
const GERBANG_CHOICE = GERBANG + "pilihan dua langkah";
const GERBANG_CANCEL = GERBANG + "pilihan dua langkah (Stop)";
const GERBANG_CONFIRM = GERBANG + "confirm 2 opsi"; // = GERBANG_CONFIRM di seed_ui_audit.py
const GERBANG_PLAN = GERBANG + "kartu Plan";
const GERBANG_DIFF =GERBANG + "diff di chat";
const GERBANG_EXPLAIN = GERBANG + "Explain 3 giliran";
const DEMO_EXPIRED = "[Demo] Izin kedaluwarsa";
const GERBANG_SOURCES =GERBANG + "sumber 2 jawaban";
const GERBANG_SOURCES_NONE = GERBANG + "sumber 3 jawaban";
const FILE_CHAT = "Widget · W4 Kode dan diagram"; // jawaban dengan artefak dokumen (kartu Files; artefak ai-generated/ tidak ditampilkan di Files)
const GERBANG_SUBAGENT = GERBANG + "subagen warna violet";
const DEMO_SUBAGENT = "[Demo] Subagen selesai dan berjalan";
const DEMO_SIDE = "[Demo] Side chat dan chapters";
const DEMO_GALERI = "[Demo] Galeri activity";
// Radix DropdownMenu membuka lewat pointerdown, bukan click.
const MORE_MENU = `(async () => { await new Promise((r) => setTimeout(r, 800)); document.querySelector('header.app-toolbar [aria-label="More actions"]')?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" })); await new Promise((r) => setTimeout(r, 500)); return true; })()`;
const DEMO_GIT ="[Demo] Folder git (2 branch, 1 worktree)";
const CHAT_COL = "#main"; // 11.1e: panel chat Works (toolbar + kolom + pil + composer); `[data-chat-column]` saja tidak memuat pil dan composer (B4). Padanan: panel kolom chat mockup (`#tabs + div`)
const ask = (title) => ({ title, ready: "[data-question-card]", shot: CHAT_COL });
const channel = (label) => ({
  route: "#/chat",
  ready: '[aria-label="Filter by channel"] button', // 11.1c: tunggu Recents termuat sebelum klik
  // 11.1c: `.click()` mengembalikan undefined, jadi versi lama `?.click() ?? "..."` selalu menulis catatan "tombol tidak ada" walau klik berhasil.
  click: `(() => { const b = [...document.querySelectorAll('[aria-label="Filter by channel"] button')].find((x) => x.textContent.trim().toLowerCase() === ${JSON.stringify(label)}); if (!b) return "Works: tombol filter kanal tidak ada (seed tanpa percakapan untuk kanal ini)"; b.click(); return true; })()`,
  shot: "aside[data-sidebar-mode]",
});
const rail = (title, click = "") => ({ title, rail: true, ready: "[data-session-rail]", click: click ? `(async () => { await new Promise((r) => setTimeout(r, 900)); ${click} return true; })()` : undefined });
const src = (title, click) => ({ ...rail(title, click), ready: '[data-session-rail] [data-source]' });
export const SECTIONS = {
  "kartu-inline": {
    mockShot: "#tabs + div", // 11.1e: panel abu-abu (kolom chat + composer), bukan seluruh body (tombol keadaan ikut)
    skipTop: "header.app-toolbar", // 11.1m (G6): foto Works dimulai di bawah toolbar (mockup tanpa toolbar)
    cropW: 800, // kolom mockup 620 px, kolom Works maks 768 px: keduanya dipotong di tengah ke 800 px (lebar CSS sama)
    states: {
      choice: { mock: `.st[onclick="go('choice')"]`, works: ask("AskUser · multi-langkah") },
      confirm: { mock: `.st[onclick="go('confirm')"]`, works: ask(GERBANG_CONFIRM) }, // 11.1e (B3): kartu 2 opsi (confirmPair), bukan "pilihan tunggal" 3 opsi
      approval: { mock: `.st[onclick="go('approval')"]`, works: ask("AskUser · persetujuan kode") },
      approvalLong: { mock: `.st[onclick="go('approvalLong')"]`, works: ask("AskUser · persetujuan shell panjang") },
      approvalFile: { mock: `.st[onclick="go('approvalFile')"]`, works: ask("AskUser · persetujuan diff") },
      chatDiff: { mock: `.st[onclick="go('chatDiff')"]`, works: { title: GERBANG_DIFF, shot: CHAT_COL, ready: "[data-activity-group]", click: `(async () => { await new Promise((r) => setTimeout(r, 600)); document.querySelector("[data-activity-group] > button")?.click(); await new Promise((r) => setTimeout(r, 500)); return true; })()` } }, // diff di chat (9.9a): buka grup aktivitas (baris edit terbuka sendiri; mengkliknya lagi menutupnya)
      // Answered: jawaban dicegat dan dijawab SSE yang tetap terbuka (model tidak dipanggil, kartu di DB tidak dihabiskan).
      answered: { mock: `.st[onclick="go('answered')"]`, works: { title: GERBANG_CHOICE, reseed: true, ready: "[data-question-card]", click: `(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const f = window.fetch; window.fetch = (input, init) => { const body = typeof init?.body === "string" ? init.body : ""; if (body.includes('"selected"')) { const u = new URL(String(input.url ?? input)); f(u.origin + "/api/pending-tool-calls/" + JSON.parse(body).pending_id, { method: "DELETE", headers: init.headers }); const nl = String.fromCharCode(10, 10); const cid = new URLSearchParams(location.hash.split("?")[1]).get("c"); return Promise.resolve(new Response("data: " + JSON.stringify({ type: "token", text: "Oke." }) + nl + "data: " + JSON.stringify({ type: "done", conversation_id: cid, message_id: null, model: "uji", route: null, sources: null, web_sources: null, images: null, message: "Oke." }) + nl, { status: 200, headers: { "Content-Type": "text/event-stream" } })); } return f(input, init); }; const card = () => document.querySelector("[data-question-card]"); const btn = (t) => [...card().querySelectorAll("button")].find((b) => b.innerText.trim().startsWith(t)); card().querySelectorAll("[data-option]")[0].click(); await w(300); btn("Next").click(); await w(300); card().querySelectorAll("[data-option]")[1].click(); await w(300); btn("Submit").click(); await w(2000); return true; })()`, shot: CHAT_COL } },
      expired: { mock: `.st[onclick="go('expired')"]`, works: ask(DEMO_EXPIRED) },
      cancelled: { mock: `.st[onclick="go('cancelled')"]`, works: { title: GERBANG_CANCEL, reseed: true, ready: "[data-question-card]", click: `(async () => { document.querySelector('[aria-label="Stop answer"]')?.click(); await new Promise((r) => setTimeout(r, 1500)); return true; })()`, shot: "[data-chat-column]" } },
    },
  },
  // P0.4: pane Appearance dan Notifications (mockup saja; sisi Works menunggu 5.x/6.x/7.x)
  settings: {
    mockShot: ".mod", // 11.1e: modal Settings (mockup 900x600) <-> `[role=dialog]` Works; keadaan tanpa `shot` di Works (popover tema kode, toast) tetap jendela penuh: `shot: "#vp"` di sisi mockup
    states: {
      ...Object.fromEntries(
      ["models-awal", "appearance-awal", "appearance-kode", "appearance-tema-terang", "appearance-tema-gelap", "appearance-font-interfaz", "appearance-font-respons", "appearance-font-ukuran-kode", "appearance-font-salah", "appearance-sorotan", "notif-awal", "notif-jenis", "notif-mati", "notif-jam-tenang", "notif-tersimpan", "appearance-penuh", "notif-penuh", "notif-mati-penuh", "notif-jam-tenang-penuh"].map((k) => [k, { mock: k === "models-awal" ? `.it[data-p="models"]` : `button[data-st="${k}"]`, works: k === "appearance-awal" ? { route: "#/settings?section=appearance", shot: "[role=dialog]" } : null }]), // 8.2b: pane Models & keys dipilih lewat nav mockup
      ),
      // 9.14: pane Notifications (14b.21k). Pengaturan bertahan antar keadaan, jadi tiap keadaan dinormalkan dulu (master nyala, jam tenang mati, Telegram nyala) lalu diubah ke keadaan target.
      ...Object.fromEntries(
        [
          ["notif-awal", ""],
          ["notif-jenis", `[...document.querySelectorAll('[role=dialog] h2')].find((h) => h.textContent === 'Chat').scrollIntoView({ block: 'start' });`],
          ["notif-mati", `await set('Desktop notifications', false);`],
          ["notif-jam-tenang", `await set('Quiet hours', true);`],
          ["notif-tersimpan", `await set('Play sound', true); await set('Play sound', false);`, true],
          ["notif-penuh", ""],
          ["notif-mati-penuh", `await set('Desktop notifications', false);`],
          ["notif-jam-tenang-penuh", `await set('Quiet hours', true);`],
        ].map(([key, action, withToast]) => [
          key,
          {
            mock: `button[data-st="${key}"]`,
            ...(withToast ? { shot: "#vp" } : {}),
            works: {
              route: "#/settings?section=notifications",
              ...(withToast ? {} : { shot: "[role=dialog]" }),
              click: `(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const sw = (n) => document.querySelector('[role=dialog] [role=switch][aria-label="' + n + '"]'); const set = async (n, on) => { await w(700); if ((sw(n).getAttribute('aria-checked') === 'true') !== on) { sw(n).click(); await w(700); } }; await w(600); await set('Desktop notifications', true); await set('Quiet hours', false); ${action} await w(300); ${withToast ? "" : "document.querySelectorAll('[data-sonner-toast]').forEach((t) => { t.style.display = 'none'; });"} ${key.endsWith("-penuh") ? "const d = document.querySelector('[role=dialog]'); d.style.height = 'auto'; d.style.maxHeight = 'none'; d.style.top = '16px'; d.style.translate = '-50% 0'; d.querySelector('.overflow-y-auto').style.overflow = 'visible'; await w(300);" : ""} return true; })()`,
            },
          },
        ]),
      ),
      "appearance-ui-small": { mock: 'button[data-st="appearance-awal"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { const g = document.querySelector('[role=dialog] [role=radiogroup][aria-label="Interface text size"]'); [...g.querySelectorAll('[role=radio]')].find((r) => r.textContent === "Small").click(); await new Promise((r) => setTimeout(r, 400)); return true; })()` } }, // 9.3: mockup tidak menskalakan teks; sisi mockup = keadaan awal
      "appearance-lebar-narrow": { mock: 'button[data-st="appearance-awal"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { const g = document.querySelector('[role=dialog] [role=radiogroup][aria-label="Transcript width"]'); [...g.querySelectorAll('[role=radio]')].find((r) => r.textContent === "Narrow").click(); await new Promise((r) => setTimeout(r, 400)); return true; })()` } }, // 9.4
      "appearance-lebar-wide": { mock: 'button[data-st="appearance-awal"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { const g = document.querySelector('[role=dialog] [role=radiogroup][aria-label="Transcript width"]'); [...g.querySelectorAll('[role=radio]')].find((r) => r.textContent === "Wide").click(); await new Promise((r) => setTimeout(r, 400)); return true; })()` } },
      "appearance-font-interfaz": { mock: 'button[data-st="appearance-font-interfaz"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { const c = document.querySelector('[role=dialog] [role=combobox][aria-label="Interface font"]'); c.scrollIntoView({ block: 'start' }); await new Promise((r) => setTimeout(r, 200)); c.click(); await new Promise((r) => setTimeout(r, 500)); return true; })()` } }, // 9.5: dropdown terbuka
      "appearance-font-respons": { mock: 'button[data-st="appearance-font-respons"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { const c = document.querySelector('[role=dialog] [role=combobox][aria-label="Response font"]'); c.scrollIntoView({ block: 'start' }); await new Promise((r) => setTimeout(r, 200)); c.click(); await new Promise((r) => setTimeout(r, 500)); return true; })()` } },
      "appearance-motion-reduced": { mock: 'button[data-st="appearance-awal"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { const g = document.querySelector('[role=dialog] [role=radiogroup][aria-label="Motion"]'); g.scrollIntoView({ block: 'center' }); [...g.querySelectorAll('[role=radio]')].find((r) => r.textContent === "Reduced").click(); await new Promise((r) => setTimeout(r, 400)); return true; })()` } },
      "appearance-kode": { mock: 'button[data-st="appearance-kode"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { document.querySelector('[role=dialog] input[aria-label="Code font"]').scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 300)); return true; })()` } }, // 9.6: kartu Code font + Code font size (kartu tema kode menyusul 9.7)
      "appearance-tema-terang": { mock: 'button[data-st="appearance-tema-terang"]', shot: "#vp", works: { route: "#/settings?section=appearance", click: `(async () => { const c = document.querySelector('[role=dialog] [role=combobox][aria-label="Light code theme"]'); c.scrollIntoView({ block: 'start' }); await new Promise((r) => setTimeout(r, 200)); c.click(); await new Promise((r) => setTimeout(r, 600)); return true; })()` } }, // 9.10: pemilih tema kode terbuka
      "appearance-tema-gelap": { mock: 'button[data-st="appearance-tema-gelap"]', shot: "#vp", works: { route: "#/settings?section=appearance", click: `(async () => { const c = document.querySelector('[role=dialog] [role=combobox][aria-label="Dark code theme"]'); c.scrollIntoView({ block: 'start' }); await new Promise((r) => setTimeout(r, 200)); c.click(); await new Promise((r) => setTimeout(r, 600)); return true; })()` } }, // 9.10: pemilih tema kode terbuka
      "appearance-font-ukuran-kode": { mock: 'button[data-st="appearance-font-ukuran-kode"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { const c = document.querySelector('[role=dialog] [role=combobox][aria-label="Code font size"]'); c.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 200)); c.click(); await new Promise((r) => setTimeout(r, 500)); return true; })()` } },
      "appearance-font-salah": { mock: 'button[data-st="appearance-font-salah"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { const i = document.querySelector('[role=dialog] input[aria-label="Code font"]'); i.scrollIntoView({ block: 'center' }); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Fira Code!!'); i.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 400)); return true; })()` } },
      "appearance-penuh": { mock: 'button[data-st="appearance-penuh"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { const d = document.querySelector('[role=dialog]'); d.style.height = 'auto'; d.style.maxHeight = 'none'; d.style.top = '16px'; d.style.translate = '-50% 0'; const pane = d.querySelector('.overflow-y-auto'); pane.style.overflow = 'visible'; await new Promise((r) => setTimeout(r, 400)); return true; })()` } }, // 9.11: pane penuh tanpa gulir (hanya untuk foto)
      "appearance-ui-large": { mock: 'button[data-st="appearance-awal"]', works: { route: "#/settings?section=appearance", shot: "[role=dialog]", click: `(async () => { const g = document.querySelector('[role=dialog] [role=radiogroup][aria-label="Interface text size"]'); [...g.querySelectorAll('[role=radio]')].find((r) => r.textContent === "Large").click(); await new Promise((r) => setTimeout(r, 400)); return true; })()` } },
      // 8.2f: pane Diagnostics (kartu Status + saklar Developer mode) dan pane Developer sesudah saklar dinyalakan
      "diag-awal": { mock: '.it[data-p="diag"]', works: { route: "#/settings?section=diagnostics", shot: "[role=dialog]", click: `(async () => { const sw = document.querySelector('[role=dialog] [role=switch][aria-label="Developer mode"]'); if (sw?.getAttribute("aria-checked") === "true") sw.click(); await new Promise((r) => setTimeout(r, 600)); return true; })()` } },
      "dev-nyala": {
        mock: ['.it[data-p="diag"]', "#devTg", '.it[data-p="dev"]'],
        works: {
          route: "#/settings?section=diagnostics",
          shot: "[role=dialog]",
          click: `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const dm = document.querySelector('[role=dialog] [role=switch][aria-label="Developer mode"]'); if (dm?.getAttribute("aria-checked") !== "true") dm?.click(); await wait(500); [...document.querySelectorAll('[role=dialog] nav a')].find((a) => a.textContent.trim() === "Developer")?.click(); await wait(800); const mk = (t) => [...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === t); mk("Create token")?.click(); await wait(800); mk("I have copied it")?.click(); await wait(500); return true; })()`, // 11.1o: token dibuat supaya baris Token memperlihatkan 4 karakter akhir
        },
      },
      // 8.2c: pane Usage & budget (klik item nav; pembanding Works = screenshot Electron di docs/status/uji-14b/p8-2c/)
      "usage-budget": { mock: `.it[data-p="usage"]`, works: null },
      // 8.2d: pane Access dan Personal
      "access": { mock: `.it[data-p="access"]`, works: null },
      "personal": { mock: `.it[data-p="personal"]`, works: null },
      // 8.2e: pane Automations
      "automations": { mock: `.it[data-p="auto"]`, works: null },
    },
  },
  "sidebar-kanal": {
    mockShot: "#sbMulti", // 11.1e: sidebar (280 px) <-> `aside[data-sidebar-mode]` (240 px); selisih lebar = beda desain N1, bukan metode foto
    states: {
      ...Object.fromEntries(["all", "desktop", "whatsapp", "telegram", "email"].map((k) => [k, { mock: `#seg button[data-f="${k}"]`, works: channel(k) }])),
      // 5.3a: Recents satu kanal tanpa judul kanal (varian A dipilih pemilik) (mockup saja; urutan terakhir karena menyembunyikan #seg)
      "satu-a": { mock: "#one-a", works: null },
    },
  },
  // 5.1a/6.1a/6.4a: sidebar, kartu Environment (baris folder), kartu Files. Foto Works = jendela penuh (mockup #vp) atau rail (mockup body).
  sidebar: {
    mockShot: "#vp",
    states: {
      // 11.1e: foto elemen sidebar (`#sb` <-> `aside[data-sidebar-mode]`), bukan jendela penuh.
      expanded: { mock: "#bExp", shot: "#sb", works: { route: "#/chat", ready: "aside[data-sidebar-mode]", shot: "aside[data-sidebar-mode]" } },
      rail: { mock: "#bRB", shot: "#sb", works: { route: "#/chat", sidebar: "rail", ready: "aside[data-sidebar-mode]", shot: "aside[data-sidebar-mode]" } },
      "rail-12": { mock: "#bRB12", shot: "#sb", works: { route: "#/chat", sidebar: "rail", ready: "aside[data-sidebar-mode]", shot: "aside[data-sidebar-mode]" } }, // badge angka 12 bergantung jumlah item Inbox seed
      // 11.1m (SB3): kartu Environment dibuka dulu (tertutup bawaan sejak 11.1i), supaya baris folder/Git terlihat seperti mockup.
      "folder-b": { mock: "#fvB", shot: "body", works: { ...rail(DEMO_GIT, `document.querySelector('[data-session-rail] section[aria-label="Environment"] button')?.click(); await new Promise((r) => setTimeout(r, 500));`), shot: "[data-session-rail]" } },
      "folder-b-hover": { mock: "#fvBh", shot: "body", works: { ...rail(DEMO_GIT, `document.querySelector('[data-session-rail] section[aria-label="Environment"] button')?.click(); await new Promise((r) => setTimeout(r, 500));`), shot: "[data-session-rail]", hover: '[data-session-rail] section[aria-label="Environment"] .group' } },
      "files-c": { mock: "#flC", shot: "body", works: { ...rail(FILE_CHAT), ready: '[data-session-rail] section[aria-label="Files"] .group', shot: "[data-session-rail]" } },
      "files-c-hover": { mock: "#flCh", shot: "body", works: { ...rail(FILE_CHAT), ready: '[data-session-rail] section[aria-label="Files"] .group', shot: "[data-session-rail]", hover: '[data-session-rail] section[aria-label="Files"] .group' } },
      "files-c-menu": { mock: "#flCm", shot: "body", works: { ...rail(FILE_CHAT, `const r = document.querySelector('[data-session-rail] section[aria-label="Files"] .group'); r.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 1100, clientY: r.getBoundingClientRect().top + 8 }));`), ready: '[data-session-rail] section[aria-label="Files"] .group', shot: "body" } },
    },
  },
  // 6.5a/6.5: pemilihan jawaban dan kartu Sources. Foto body mockup (tombol keadaan dan caption ikut); Works = jendela penuh dengan rail terbuka.
  sources: {
    mockShot: "body",
    states: {
      latest: { mock: "#stLatest", works: src(GERBANG_SOURCES, "") },
      old: { mock: "#stOld", works: src(GERBANG_SOURCES, `document.querySelectorAll("[data-answer-select]")[0]?.click();`) },
      none: { mock: "#stNone", works: { ...src(GERBANG_SOURCES_NONE, ""), ready: "[data-session-rail] section[aria-label=\"Sources\"]" } },
      hover: { mock: "#stHover", works: { ...src(GERBANG_SOURCES, ""), hover: '[data-answer-select]:not([aria-pressed="true"])' } },
      focus: { mock: "#stFocus", works: src(GERBANG_SOURCES, `document.querySelectorAll("[data-answer-select]")[0]?.focus();`) },
      hl: { mock: "#stHl", works: src(GERBANG_SOURCES, `document.querySelector("[data-cite]")?.click();`) },
    },
  },
  // 6.6/6.6a: kartu subagen di Session rail. "awal" = run berjalan + selesai (data demo); a-violet = profil kustom ikon code violet. Browser dikendalikan/jejak kosong: kartu Browser activity tersembunyi bila browser mati (seed tidak menyalakannya).
  subagen: {
    mockShot: "body", // 11.1e: tanpa padanan elemen: mockup hanya memuat kartu subagen (`.ins` 330x192), rail Works memuat semua kartu
    states: {
      awal: { mock: null, works: rail(DEMO_SUBAGENT, "") },
      menunggu: { mock: "#a2", works: { ...rail(DEMO_SUBAGENT, ""), shot: '[data-subagent-card][data-status="waiting"]' } }, // 11.1l: kartu "Waiting for <profil>" (writer menunggu researcher)
      "a-violet": { mock: "#vA", works: rail(GERBANG_SUBAGENT, `document.querySelector("[data-subagent-group] > button")?.click(); await new Promise((r) => setTimeout(r, 500));`) }, // buka grup agar baris berikon profil (violet) terlihat
      "browser-kontrol": { mock: "#vB", works: null }, // 10.4: butuh browser dikendalikan agent (kartu Browser activity); tidak ada di seed
      "browser-jejak-kosong": { mock: "#vB0", works: null },
    },
  },
  // 5.8a: rail + side chat. Works memakai percakapan demo dengan 2 tab side chat + chapters; lebar 1024 dipaksa lewat `width`.
  "side-chat": {
    mockShot: "#shot",
    states: {
      "1280-expand": { mock: "#p1b", works: { title: DEMO_SIDE, rail: true, sideLayout: { position: "right", width: 640 }, ready: "[data-composer-input]", press: [{ key: ";", ctrl: true, code: "Semicolon", vk: 186 }] } },
      "1024-side-overlay": { mock: "#p2b", works: { title: DEMO_SIDE, rail: true, width: 1024, ready: "[data-composer-input]", press: [{ key: ";", ctrl: true, code: "Semicolon", vk: 186 }] } },
      "1024-polos-overlay": { mock: "#p2b0", works: { title: DEMO_SIDE, rail: true, width: 1024, ready: "[data-composer-input]" } },
      "bg-b1-menu": { mock: "#bgB1", works: { route: "#/chat", live: "run", click: MORE_MENU } }, // menu ⋯ saat giliran berjalan
      "bg-b2-sesudah": { mock: "#bgB2", works: null }, // kartu "Moved turn" butuh giliran lambat sungguhan (provider palsu, test/p5-7c-bg-giliran-interaksi.mjs)
      "bg-b3-tanpa-giliran": { mock: "#bgB3", works: { title: DEMO_SIDE, click: MORE_MENU } },
    },
  },
  // 7.1/7.6: ringkasan perubahan + footer perubahan (giliran selesai) dan kartu Plan.
  "chat-changes": {
    mockShot: ".main", // 11.1e: panel utama (toolbar + kolom chat + composer) <-> `main#main`; sidebar dan rail tidak ikut
    states: {
      done: { mock: null, works: { title: DEMO_GALERI, shot: "#main", ready: "[data-activity-group]", click: `(async () => { await new Promise((r) => setTimeout(r, 600)); (document.querySelector("[data-turn-changes]") ?? document.querySelector('[data-activity-row="edit"]'))?.scrollIntoView({ block: "center" }); await new Promise((r) => setTimeout(r, 400)); return true; })()` } },
      plan: { mock: '.ctl button[data-s="plan"]', works: { title: GERBANG_PLAN, shot: "#main", ready: "[data-question-card]" } },
    },
  },
  // 7.1/4.2: halaman chat penuh dengan giliran berjalan (Working…, daftar tool, memuat skill).
  "chat-stream": {
    mockShot: "body",
    states: {
      awal: { mock: null, works: { route: "#/chat", live: "stream" } },
      // Pemeriksa crash #185 (ChatExplainGutter di 1488–1712 px): chat 3 giliran dengan catatan Explain pada jawaban terakhir. Sisi mockup = keadaan awal (tidak ada padanan). Jalankan dengan --widths 1488,1600,1712; galat/crash masuk console.json.
      "crash-185": { mock: null, works: { title: GERBANG_EXPLAIN, rail: true, ready: "[data-explain-marker]", click: `new Promise((r) => setTimeout(() => r(true), 1200))` } },
      "crash-185-rail-tutup": { mock: null, works: { title: GERBANG_EXPLAIN, ready: "[data-explain-marker]", click: `new Promise((r) => setTimeout(() => r(true), 1200))` } },
    },
  },
  inbox: {
    mockShot: "#app .main", // 11.1e: panel utama Inbox (toolbar + daftar) <-> `main#main`; sidebar tidak ikut (beda sidebar ada di seksi `sidebar`)
    states: {
      awal: { mock: null, works: { route: "#/inbox", shot: "#main" } },
      // 11.1m (G7): done = keputusan pertama diputuskan (mockup: `.item.dec .act` -> "Done · Allow once"; Works: "Allow once" pada kartu izin job -> lencana Done); updates = panel digulir ke seksi Updates di kedua sisi.
      done: { mock: ".item.dec .act", works: { route: "#/inbox", shot: "#main", click: `(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); await w(800); [...document.querySelectorAll("[data-inbox-item] [role=group] button")].find((b) => b.textContent === "Allow once")?.click(); await w(1500); document.querySelector("[data-inbox-item][data-done]")?.scrollIntoView({ block: "center" }); await w(300); return true; })()` } },
      updates: { mock: "js:[...document.querySelectorAll('.sec')].find((x) => x.textContent.startsWith('Updates')).scrollIntoView({ block: 'start' })", works: { route: "#/inbox", shot: "#main", click: `(async () => { document.querySelector("#recent-title")?.scrollIntoView({ block: "start" }); await new Promise((r) => setTimeout(r, 300)); return true; })()` } },
    },
  }, // 8.5: seksi Inbox (halaman Inbox; Knowledge/Tasks ada di sub-phase lain)
  // 7.1: lima keadaan stream aktivitas. done/stop = riwayat demo (giliran selesai dan giliran dihentikan); run/wait/rec = giliran hidup lewat stream tiruan.
  "activity-stream": {
    mockShot: "#as",
    states: {
      done: { mock: '#seg [data-k="done"]', works: { title: DEMO_GALERI, ready: "[data-activity-group]" } },
      run: { mock: '#seg [data-k="run"]', works: { route: "#/chat", live: "run" } },
      wait: { mock: '#seg [data-k="wait"]', works: { route: "#/chat", live: "wait" } },
      stop: { mock: '#seg [data-k="stop"]', works: { title: DEMO_GALERI, ready: "[data-activity-group]" } }, // giliran terakhir percakapan ini = dihentikan
      rec: { mock: '#seg [data-k="rec"]', works: { route: "#/chat", live: "rec" } },
    },
  },
};

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);

if (flag("list")) {
  for (const [id, sec] of Object.entries(SECTIONS)) console.log(`${id}: ${Object.entries(sec.states).map(([k, v]) => (v.works ? k : `${k}(mockup saja)`)).join(", ")}`);
  process.exit(0);
}
const sectionId = option("section");
const section = SECTIONS[sectionId];
if (!section) {
  console.error(`--section wajib salah satu dari: ${Object.keys(SECTIONS).join(", ")} (lihat --list)`);
  process.exit(2);
}
const stateArg = option("state", "all");
const stateNames = stateArg === "all" ? Object.keys(section.states) : stateArg.split(",");
for (const name of stateNames) {
  if (!section.states[name]) {
    console.error(`keadaan "${name}" tidak ada di ${sectionId}: ${Object.keys(section.states).join(", ")}`);
    process.exit(2);
  }
}
const widths = option("widths", "1280,1712").split(",").map(Number);
const themes = option("themes", "light,dark").split(",");
const only = option("only", "both");
const outDir = resolve(option("out", join(tmpdir(), `gerbang-mockup-${Date.now()}`)));
if (widths.some((w) => !(w >= 320)) || themes.some((t) => !["light", "dark"].includes(t))) {
  console.error("--widths angka >= 320; --themes light,dark");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const file = (state, theme, width, side) => `${sectionId}-${state}-${theme}-${width}-${side}.png`;
const results = []; // { state, theme, width, mockup, works, note }

async function waitFor(check, { timeout = 90_000, interval = 300, label = "kondisi" } = {}) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await check();
      if (v) return v;
    } catch {
      /* coba lagi */
    }
    await sleep(interval);
  }
  throw new Error(`timeout menunggu ${label}`);
}

/**
 * Foto elemen `selector` (atau viewport penuh bila null/tidak ada). Mengembalikan false bila selector tidak ditemukan.
 * 11.1e (G3): ukuran foto = ukuran CSS elemen (offsetWidth), jadi elemen mockup yang diskalakan transform (`.app` di seksi jendela penuh)
 * difoto pada ukuran aslinya, setara elemen Works. `cropW`: elemen lebih lebar dipotong di tengah ke lebar itu di kedua sisi (kolom chat 620 px vs kolom Works).
 */
async function shoot(page, selector, path, cropW, skipTop) {
  // 11.1m (G6): `skipTop` = selector toolbar di dalam elemen; foto dimulai di bawahnya, jadi pemotongan tengah `cropW` tidak memenggal judul toolbar (mockup tidak punya toolbar).
  const rect = selector ? await page.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); const k = e.offsetWidth && r.width ? e.offsetWidth / r.width : 1; let x = r.x + scrollX, w = r.width; const hd = ${JSON.stringify(skipTop || "")} ? e.querySelector(${JSON.stringify(skipTop || "")}) : null; const cut = hd ? Math.max(0, hd.getBoundingClientRect().bottom - r.y) : 0; const crop = ${Number(cropW) || 0} / k; if (crop && w > crop) { x += (w - crop) / 2; w = crop; } return { x, y: r.y + scrollY + cut, width: Math.ceil(w), height: Math.ceil(r.height - cut), k }; })()`) : null;
  const params = rect && rect.width > 0 && rect.height > 0 ? { format: "png", clip: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, scale: rect.k }, captureBeyondViewport: true } : { format: "png" };
  const { data } = await page.send("Page.captureScreenshot", params);
  writeFileSync(join(outDir, path), Buffer.from(data, "base64"));
  return Boolean(rect) || !selector;
}

// --- sisi mockup ---------------------------------------------------------------------------------------------------
async function runMockup() {
  const browserPath = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((p) => p && existsSync(p));
  if (!browserPath) throw new Error("Chrome/Edge tidak ditemukan (isi CHROME_PATH)");
  const port = 20000 + Math.floor(Math.random() * 900);
  const profile = mkdtempSync(join(tmpdir(), "gerbang-chrome-"));
  const browser = spawn(browserPath, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--headless=new", "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
  let page;
  try {
    await waitFor(async () => (await listTargets(port)).some((t) => t.type === "page"), { label: "Chrome headless" });
    page = await connectPage(port, { urlIncludes: "" });
    await page.send("Page.enable");
    // 1) muat mockup penuh, ambil srcdoc seksi (peramban yang mengurai entitas HTML), simpan sebagai halaman mandiri
    await page.send("Page.navigate", { url: pathToFileURL(mockupFile).href });
    await waitFor(() => page.evaluate("document.readyState !== 'loading'"), { label: "mockup termuat" });
    const srcdoc = await page.evaluate(`document.querySelector(${JSON.stringify(`#${sectionId} iframe`)})?.srcdoc ?? null`);
    if (!srcdoc) throw new Error(`seksi #${sectionId} tidak punya iframe srcdoc di mockup-14b.html`);
    const standalone = join(outDir, `${sectionId}-mockup.html`);
    writeFileSync(standalone, srcdoc);
    for (const width of widths) {
      for (const theme of themes) {
        await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
        await page.send("Page.navigate", { url: pathToFileURL(standalone).href });
        await waitFor(() => page.evaluate("document.readyState !== 'loading'"), { label: "seksi mockup termuat" });
        await page.evaluate(`document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)}); document.body.style.background = "var(--surface-1)"; true`);
        await sleep(400); // webfont ikon (CDN) dan penyusunan ulang
        for (const name of stateNames) {
          const st = section.states[name];
          const row = rowFor(name, theme, width);
          // `mock` boleh berupa daftar selector yang diklik berurutan (mis. buka pane lalu nyalakan saklar).
          for (const selector of [st.mock].flat().filter(Boolean)) {
            // 11.1m (G7): `js:<ekspresi>` = langkah skrip (mis. menggulir panel mockup); selain itu klik selector.
            const ok = selector.startsWith("js:") ? await page.evaluate(`(() => { ${selector.slice(3)}; return true; })()`) : await page.evaluate(`(() => { const b = document.querySelector(${JSON.stringify(selector)}); if (!b) return false; b.click(); return true; })()`);
            if (!ok) {
              row.note = `tombol mockup tidak ditemukan: ${selector}`;
              break;
            }
            await sleep(600); // transisi lebar sidebar mockup (rail) selesai
          }
          if (row.note?.startsWith("tombol mockup tidak ditemukan")) continue;
          await shoot(page, st.shot ?? section.mockShot, file(name, theme, width, "mockup"), section.cropW);
          row.mockup = file(name, theme, width, "mockup");
        }
      }
    }
  } finally {
    page?.close();
    browser.kill();
    await sleep(500);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch {
      /* Chrome masih memegang profil sementara; tidak memengaruhi hasil */
    }
  }
}

// --- giliran hidup (stream SSE tiruan) -------------------------------------------------------------------------------
const NL = String.fromCharCode(10);
/** Tombol dari Node (bukan JS halaman): pintasan aplikasi seperti Ctrl+; dan Ctrl+Shift+O hanya bereaksi pada peristiwa papan ketik nyata. */
async function press(page, k, { ctrl = false, shift = false, code = k.toUpperCase(), vk = k.toUpperCase().charCodeAt(0), text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: k, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: k, code, windowsVirtualKeyCode: vk });
}
const APPROVAL_FRAME = { type: "ask_user_question", pending_id: "p-gerbang", conversation_id: "conv-gerbang", questions: [{ question: "Allow run_shell?", header: "Permission", multiSelect: false, kind: "approval", tool: "run_shell", target: "git push origin fix-parser-utc", summary: "Publishes the branch so the PR can be opened.", detail: { type: "command", text: "git push origin fix-parser-utc" }, options: [{ id: "approve", label: "Allow once", tone: "primary" }, { id: "approve_session", label: "Allow for this chat" }, { id: "deny", label: "Deny", tone: "danger" }] }] };
const LIVE_FRAMES = {
  run: [{ type: "status", stage: "generating" }, { type: "tool_activity", id: "c1", name: "run_shell", kind: "shell", summary: "Run command npm test", target: "npm test -- parser", status: "running" }],
  stream: [{ type: "status", stage: "generating" }, { type: "tool_activity", id: "l1", name: "list_dir", kind: "read", summary: "Listed D:\\Docs", target: "D:\\Docs", status: "ok", duration_ms: 40, result_preview: "14 items" }, { type: "tool_activity", id: "l2", name: "load_skill", kind: "read", summary: "Loading skill pdf…", target: "pdf", status: "running" }],
  wait: [{ type: "status", stage: "generating" }, { type: "tool_activity", id: "c1", name: "run_shell", kind: "shell", summary: "Run command npm test", target: "npm test -- parser", status: "error", exit_code: 1, duration_ms: 6100, result_preview: "FAIL src/parser.test.ts" }, { type: "tool_activity", id: "c2", name: "read_file", kind: "read", summary: "Read src/parser.ts", target: "src/parser.ts", status: "ok", duration_ms: 20 }, "APPROVAL"],
};
/** Mulai percakapan baru, pasang stream tiruan yang tetap terbuka, kirim satu pesan, lalu dorong frame `kind`. `rec` = stream putus tanpa frame penutup dan endpoint events tugas ditahan ("Reconnecting…"). */
async function liveTurn(page, kind) {
  for (let i = 0; i < 3; i++) {
    await press(page, "O", { ctrl: true, shift: true, code: "KeyO", vk: 79 });
    await sleep(700);
    if (await page.evaluate(`!document.querySelector("[data-chat-column] [id^=msg-]")`)) break;
  }
  await page.evaluate(`(() => {
    window.__sent = [];
    const realFetch = window.fetch.bind(window);
    const enc = new TextEncoder();
    const nl = String.fromCharCode(10, 10);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.endsWith("/api/chat/stream")) {
        window.__sent.push(1);
        if (${JSON.stringify(kind === "rec")}) {
          const body = new ReadableStream({ start(c) { c.enqueue(enc.encode("id: 1" + String.fromCharCode(10) + "data: " + JSON.stringify({ type: "status", stage: "generating" }) + nl)); c.close(); } });
          return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-rc" } }));
        }
        let controller;
        const body = new ReadableStream({ start(c) { controller = c; } });
        init?.signal?.addEventListener("abort", () => { try { controller.error(new DOMException("Aborted", "AbortError")); } catch {} });
        window.__push = (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + nl));
        return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-gerbang" } }));
      }
      if (url.includes("/api/tasks/t-rc/events")) return Promise.resolve(new Response(new ReadableStream({ start() {} }), { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-rc" } }));
      return realFetch(input, init);
    };
  })()`);
  await waitFor(() => page.evaluate(`!!document.querySelector("[data-composer-input]")`), { timeout: 20_000, label: "composer" });
  for (let attempt = 0; attempt < 5 && !(await page.evaluate(`window.__sent.length >= 1`)); attempt++) {
    const at = await page.evaluate(`(() => { const r = document.querySelector("[data-composer-input]").getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; })()`);
    for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
    await page.send("Input.insertText", { text: "Perbaiki tes yang gagal di CI lalu buka PR" });
    await press(page, "Enter", { code: "Enter", vk: 13, text: String.fromCharCode(13) });
    await sleep(1200);
  }
  if (kind === "rec") return sleep(2500);
  await waitFor(() => page.evaluate(`typeof window.__push === "function"`), { timeout: 20_000, label: "stream tiruan" });
  for (const frame of LIVE_FRAMES[kind]) {
    await page.evaluate(`window.__push(${JSON.stringify(frame === "APPROVAL" ? { ...APPROVAL_FRAME, questions: [{ ...APPROVAL_FRAME.questions[0], expires_at: new Date(Date.now() + 582_000).toISOString() }] } : frame)})`);
    await sleep(250);
  }
  await sleep(600);
}

// --- sisi Works ----------------------------------------------------------------------------------------------------
async function runWorks() {
  if (!existsSync(join(repoRoot, "apps", "ui", "dist", "index.html"))) throw new Error("UI belum dibangun: jalankan `npm run build` di apps/ui");
  const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
  if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
  const dataDir = mkdtempSync(join(tmpdir(), "works-gerbang-"));
  const manual = join(repoRoot, "services", "agent", "scripts", "manual");
  execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
  // 11.1c: data demo (sumber, subagen, side chat, chapters, galeri activity, kartu Expired) + tambahan gerbang (kartu Answered/Cancelled, diff chat, Explain 3 giliran).
  const seedEnv = { ...process.env, WORKS_DATA_DIR: dataDir };
  for (const mode of ["--demo", "--gerbang"]) execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir, mode], { stdio: "pipe", env: seedEnv });
  // 8.5: Inbox perlu satu item tiap jenis (izin ber-decision, skill, MCP, Done, Updates); seed_ui_audit saja hanya memberi kartu tanpa decision.
  if (process.argv.join(" ").includes("--section inbox")) execFileSync(python, ["-I", join(manual, "seed_p8_5.py"), "--data-dir", dataDir, "--compact"], { stdio: "pipe" }); // 11.1e (I2/I3): 4 kartu keputusan seperti mockup
  const port = 19000 + Math.floor(Math.random() * 900);
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
  delete env.ELECTRON_RUN_AS_NODE;
  const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
  let page;
  try {
    await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), { label: "jendela Works" });
    page = await connectPage(port);
    await page.send("Runtime.enable");
    await page.send("Page.enable");
    await page.send("Log.enable").catch(() => {});
    page.on(recordConsole);
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    await waitFor(() => page.evaluate("typeof window.works === 'object' && !!window.works.apiBase"), { label: "window.works" });
    // Run subagen "berjalan" harus disisipkan sesudah backend menyala (start backend menandai run berjalan sebagai batal).
    execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir, "--demo-running"], { stdio: "pipe", env: seedEnv });
    const loadTitles = async () => {
      const convs = await page.evaluate(`(async () => {
        const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } });
        return (await r.json()).conversations.map((c) => ({ id: c.id, title: c.title }));
      })()`);
      return new Map(convs.map((c) => [c.title, c.id]));
    };
    let byTitle = await loadTitles();
    for (const theme of themes) {
      await page.evaluate(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
      for (const width of widths) {
        for (const name of stateNames) {
          const w = section.states[name].works;
          const row = rowFor(name, theme, width);
          consoleContext = { section: sectionId, state: name, theme, width };
          if (!w) {
            row.note = (row.note ? `${row.note}; ` : "") + "Works: belum ada data/UI untuk keadaan ini";
            continue;
          }
          if (w.reseed) {
            // Keadaan yang menghabiskan kartu tertunda (Answered, Cancelled): percakapannya dibuat ulang sebelum tiap foto.
            execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir, "--gerbang", "--reset-kartu"], { stdio: "pipe", env: seedEnv });
            byTitle = await loadTitles();
          }
          const id = w.title ? byTitle.get(w.title) : undefined;
          if (w.title && !id) {
            row.note = `percakapan seed "${w.title}" tidak ada`;
            continue;
          }
          try {
          await page.send("Emulation.setDeviceMetricsOverride", { width: w.width ?? width, height: 900, deviceScaleFactor: 1, mobile: false });
          // Keadaan rail dan sidebar bertahan di localStorage antar keadaan: ditetapkan eksplisit tiap keadaan (rail: 1 = terbuka; bawaan tertutup).
          await page.evaluate(`(localStorage.setItem("works.sessionRail", ${JSON.stringify(w.rail ? "1" : "0")}), localStorage.setItem("works.sidebarRail", ${JSON.stringify(w.sidebar === "rail" ? "1" : "0")}), localStorage.setItem("works.sidebarCollapsed", ${JSON.stringify(w.sidebar === "hidden" ? "1" : "0")}), localStorage.setItem("works.sideChat.layout", ${JSON.stringify(JSON.stringify(w.sideLayout ?? { position: "right", width: 380 }))}))`);
          await page.evaluate(`location.hash = ${JSON.stringify(w.route ?? `#/chat?c=${id}`)}`);
          await page.send("Page.reload");
          await sleep(900);
          await waitFor(() => page.evaluate(`document.readyState === "complete" && document.body.innerText.length > 20`), { timeout: 30_000, label: "halaman Works termuat" }).catch(() => {});
          if (w.ready) await waitFor(() => page.evaluate(`!!document.querySelector(${JSON.stringify(w.ready)})`), { timeout: 15_000, label: w.ready }).catch(() => (row.note = `selector siap tidak muncul: ${w.ready}`));
          if (w.live) await liveTurn(page, w.live).catch((e) => (row.note = `giliran hidup galat: ${e.message}`));
          for (const k of w.press ?? []) {
            await press(page, k.key, k);
            await sleep(900);
          }
          const clickNote = w.click ? await page.evaluate(w.click).catch((e) => `langkah klik galat: ${String(e.message).split("\n")[0]}`) : undefined;
          if (typeof clickNote === "string") row.note = clickNote;
          await sleep(700);
          if (w.hover) {
            const at = await page.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(w.hover)}); if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
            if (at) await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
            else row.note = `${row.note ? `${row.note}; ` : ""}selector hover tidak ditemukan: ${w.hover}`;
            await sleep(400);
          }
          const found = await shoot(page, w.shot, file(name, theme, width, "works"), section.cropW, w.skipTop ?? section.skipTop);
          row.works = file(name, theme, width, "works");
          if (!found) row.note = `${row.note ? `${row.note}; ` : ""}selector Works tidak ditemukan (${w.shot}); foto = viewport penuh`;
          } catch (error) {
            // Renderer mati (crash) memutus koneksi CDP: catat, sambung ulang ke jendela yang sama, lanjut ke keadaan berikutnya.
            consoleLog.push({ ...consoleContext, kind: "crash-atau-koneksi-putus", text: String(error.message).slice(0, 600) });
            row.note = `${row.note ? `${row.note}; ` : ""}galat saat memotret: ${String(error.message).split("\n")[0]}`;
            page.close();
            await sleep(2000);
            page = await connectPage(port);
            await page.send("Runtime.enable");
            await page.send("Page.enable");
            await page.send("Log.enable").catch(() => {});
            page.on(recordConsole);
          }
        }
      }
    }
  } finally {
    page?.close();
    electron.kill();
    await sleep(1500);
    try {
      rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    } catch {
      /* backend masih memegang folder sementara; tidak memengaruhi hasil */
    }
  }
}

/** Galat konsol dan crash per seksi/keadaan/tema/lebar (sisi Works). Crash renderer = Inspector.targetCrashed atau koneksi CDP putus. */
const consoleLog = [];
let consoleContext = { section: sectionId, state: "(muat)", theme: "-", width: 0 };
function recordConsole({ method, params }) {
  let entry = null;
  if (method === "Runtime.consoleAPICalled" && ["error", "assert"].includes(params.type)) entry = { kind: "console.error", text: params.args.map((a) => a.value ?? a.description ?? a.type).join(" ") };
  else if (method === "Runtime.exceptionThrown") entry = { kind: "exception", text: params.exceptionDetails.exception?.description ?? params.exceptionDetails.text };
  else if (method === "Log.entryAdded" && params.entry.level === "error") entry = { kind: "log.error", text: `${params.entry.text} ${params.entry.url ?? ""}`.trim() };
  else if (method === "Inspector.targetCrashed") entry = { kind: "render-process-gone", text: "Inspector.targetCrashed" };
  if (entry) consoleLog.push({ ...consoleContext, ...entry, text: String(entry.text).slice(0, 600) });
}

function rowFor(state, theme, width) {
  let row = results.find((r) => r.state === state && r.theme === theme && r.width === width);
  if (!row) results.push((row = { state, theme, width }));
  return row;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
function writeIndex() {
  const cell = (png, label) => (png ? `<figure><figcaption>${label}</figcaption><img src="${png}" alt="${label}"></figure>` : `<figure><figcaption>${label}: tidak ada</figcaption></figure>`);
  const body = results
    .map((r) => `<section><h2>${esc(sectionId)} · ${esc(r.state)} · ${r.theme} · ${r.width}px</h2>${r.note ? `<p class="note">${esc(r.note)}</p>` : ""}<div class="pair">${cell(r.mockup, "Mockup")}${cell(r.works, "Works")}</div></section>`)
    .join("\n");
  writeFileSync(join(outDir, "console.json"), JSON.stringify(consoleLog, null, 2));
  const consoleHtml = consoleLog.length ? `<section><h2>Galat konsol / crash (${consoleLog.length})</h2><ul>${consoleLog.map((c) => `<li><b>${esc(c.state)} ${c.theme} ${c.width}</b> [${esc(c.kind)}] ${esc(c.text)}</li>`).join("")}</ul></section>` : "<section><h2>Galat konsol / crash</h2><p>Tidak ada.</p></section>";
  writeFileSync(join(outDir, "index.html"), `<!doctype html><meta charset="utf-8"><title>Gerbang mockup · ${esc(sectionId)}</title><style>body{font:14px system-ui;margin:16px;background:#888}section{background:#fff;color:#000;margin:0 0 16px;padding:12px;border-radius:8px}.pair{display:flex;gap:12px;align-items:flex-start}figure{margin:0;flex:1;min-width:0}figcaption{font-weight:600;margin-bottom:4px}img{max-width:100%;border:1px solid #ccc}.note{color:#a60}</style><h1>${esc(sectionId)}</h1>\n${consoleHtml}\n${body}`);
}

let failed = null;
try {
  if (only !== "works") await runMockup();
  if (only !== "mockup") await runWorks();
} catch (error) {
  failed = error;
}
writeIndex();
console.log(`gerbang-mockup: ${results.filter((r) => r.mockup).length} foto mockup, ${results.filter((r) => r.works).length} foto Works\nkeluaran: ${join(outDir, "index.html")}`);
for (const r of results.filter((x) => x.note)) console.log(`  ${r.state} ${r.theme} ${r.width}: ${r.note}`);
if (failed) {
  console.error(`gerbang-mockup GAGAL: ${failed.message}`);
  process.exit(1);
}
