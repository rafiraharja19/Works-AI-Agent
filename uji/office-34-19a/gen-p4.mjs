import { writeFileSync } from "node:fs";
const reset = { js: `Object.assign(window.__perf, { longest: 0, total: 0, gap: 0 }); 1`, note: "reset" };
const read = (note) => ({ note, js: `JSON.stringify({ longest: Math.round(window.__perf.longest), total: Math.round(window.__perf.total), gap: Math.round(window.__perf.gap), pages: document.querySelectorAll("[data-page-number],[data-page-index]").length, painted: [...document.querySelectorAll("[data-page-number],[data-page-index]")].filter((p) => p.textContent.length > 20).length })` });
const scroll = (f) => ({ note: "scroll", wait: 1200, js: `[...document.querySelectorAll("#host *")].filter((e) => e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY)).forEach((e) => { e.scrollTop = e.scrollHeight * ${f}; }); 1` });
const perf = [
  reset, scroll(0.25), scroll(0.5), scroll(0.75), scroll(1), read("gulir"),
  scroll(0), { click: "Kalimat" }, reset, { chars: "mengetik di dokumen besar " }, { wait: 1500, js: "1", note: "w" }, read("ketik-awal"),
  reset, { key: "Return", n: 3 }, { wait: 1500, js: "1", note: "w" }, read("enter-awal"),
  reset, { note: "save", js: `(async () => { const t = performance.now(); const b = await window.__ed.save(); return Math.round(performance.now() - t) + " ms " + b.byteLength; })()` }, read("simpan"),
];
writeFileSync("steps-perf.json", JSON.stringify(perf));
const op = (file) => ({ id: "perf-" + file, lib: "docx", file, action: "ops", stepsFile: "steps-perf.json", width: 1280, height: 900, timeout: 180000, wait: 150000 });
const bad = ["rusak-potong.docx", "rusak-xml.docx", "bom-xml.docx", "bom-gambar.docx"].map((file) => ({ id: "bad-" + file, lib: "docx", file, action: "view", timeout: 90000, wait: 30000 }));
const shot = (file, p) => ({ id: `fid-${file}-p${p}`, lib: "docx", file, action: "view", page: String(p), width: 900, height: 1300 });
const fid = [shot("contoh.docx", 0), shot("contoh.docx", 1), shot("contoh.docx", 2), shot("kaya.docx", 0), shot("kaya.docx", 1)];
const dark = [{ id: "dark", lib: "docx", file: "contoh.docx", action: "resave", theme: "dark", width: 900, height: 900 }, { id: "light", lib: "docx", file: "contoh.docx", action: "resave", theme: "light", width: 900, height: 900 }];
writeFileSync("cases-p4.json", JSON.stringify([...["contoh.docx", "besar.docx", "raksasa.docx"].map(op), ...bad, ...fid, ...dark]));
