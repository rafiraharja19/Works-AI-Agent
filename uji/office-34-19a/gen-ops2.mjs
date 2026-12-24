import { writeFileSync } from "node:fs";
const evil = '<p>TEMPELUNDO</p>';
const paste = { note: "paste", js: `(() => { const d = new DataTransfer(); d.setData("text/html", ${JSON.stringify(evil)}); d.setData("text/plain", "x"); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); return "ok"; })()` };
const state = (note) => ({ note, js: `(() => { const h = document.querySelector("#host"); return JSON.stringify([...h.querySelectorAll("[role=alert],[role=status],[class*=notice i]")].map((x) => x.textContent.trim()).filter(Boolean).slice(0, 4)); })()` });
const a = [
  { click: "Paragraf" }, paste, { key: "z", mods: ["control"] }, { save: "u-1.docx" },
  { click: "dihapus" }, { type: "REVX " }, state("revisi"), { shot: "u-revisi" },
  { click: "komentar" }, { type: "KOMX " }, state("komentar"),
  { click: "Isi", note: "fn" }, { type: "FNX " }, state("catatan-kaki"), { shot: "u-fn" },
  { click: "Kepala", count: 2 }, { wait: 800, type: "HDRX " }, state("header"), { shot: "u-hdr" }, { save: "u-2.docx" },
];
const b = [
  { click: "isi" }, { type: "CCX " }, state("kontrol-isi"),
  { click: "mengambang" }, { type: "BOXX " }, state("kotak-teks"),
  { click: "kolom" }, { type: "COLX " }, state("kolom"), { shot: "u-kaya" }, { save: "u-3.docx" },
];
writeFileSync("steps-a.json", JSON.stringify(a));
writeFileSync("steps-b.json", JSON.stringify(b));
writeFileSync("cases-ops2.json", JSON.stringify([["a", "contoh.docx"], ["b", "kaya.docx"]].map(([s, file]) => ({ id: "ops-" + s, lib: "docx", file, action: "ops", stepsFile: `steps-${s}.json`, width: 1280, height: 900, timeout: 120000 }))));
