import { createRoot } from "react-dom/client";
import { useEffect } from "react";
import { XlsxViewer, useXlsxViewerController, setWasmSource } from "@extend-ai/react-xlsx";
import wasmUrl from "@extend-ai/react-xlsx/duke_sheets_wasm_bg.wasm?url";

setWasmSource(wasmUrl);

function App({ bytes, opt, onState }) {
  const controller = useXlsxViewerController({ file: bytes, fileName: opt.file, readOnly: !opt.action || opt.action === "view" });
  useEffect(() => onState(controller));
  return <XlsxViewer controller={controller} height="100%" isDark={opt.theme === "dark"} readOnly={controller.readOnly} />;
}

export async function run({ bytes, opt, host, report, quiet, mark, save }) {
  const el = host.appendChild(document.createElement("div"));
  el.id = "host";
  let c;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`belum selesai memuat: ${el.innerText.slice(0, 200)}`)), +(opt.wait || 45000));
    createRoot(el).render(<App bytes={bytes} opt={opt} onState={(next) => {
      c = next;
      if (next.error) { clearTimeout(timer); reject(next.error); }
      else if (!next.isLoading && next.sheets.length) { clearTimeout(timer); resolve(); }
    }} />);
  });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  mark();
  await quiet();
  report.info = { sheets: c.sheets.map((s) => s.name), tabs: c.tabs?.map((t) => t.name), canExport: c.canExport, charts: c.charts?.length, readOnly: c.readOnly, pivots: c.pivotTables?.length, env: { htmlClass: document.documentElement.className, htmlStyle: document.documentElement.getAttribute("style"), bodyStyle: document.body.getAttribute("style"), storage: Object.keys(localStorage) } };
  if (opt.page) { c.setActiveSheetIndex(+opt.page); await quiet(); }
  if (opt.action === "api" || opt.action === "ui") {
    const log = [];
    if (opt.action === "api") for (const [m, ...args] of JSON.parse(opt.ops)) {
      try {
        if (m === "sheet") c.setActiveSheetIndex(args[0]);
        else if (m === "paste") { const dt = new DataTransfer(); dt.setData("text/html", args[0]); dt.setData("text/plain", args[1]); log.push(["paste", await c.pasteFromClipboard(dt)]); }
        else if (m === "state") log.push(["state", { sheets: c.sheets.map((x) => x.name), active: c.activeSheetIndex, undo: c.canUndo, redo: c.canRedo, value: c.selectedValue, formula: c.selectedFormula }]);
        else if (typeof c[m] !== "function") log.push([m, "tidak ada di controller"]);
        else c[m](...args);
      } catch (e) { log.push([m, String(e.message || e).slice(0, 200)]); }
      await quiet(500);
    }
    else { await new Promise((done) => { window.__done = done; window.__save = async (name) => save(name, await c.getXlsxBytes()); console.log("STEPS"); }); }
    report.info.log = log;
    report.info.keys = Object.keys(c).filter((k) => /insert|delete|remove|merge|protect|sort|hide|addSheet|rename/i.test(k));
    if (opt.tag) await save(`${opt.tag}.${opt.file.split(".").pop()}`, await c.getXlsxBytes());
    if (opt.show) { c.setActiveSheetIndex(+opt.show); await quiet(); }
  }
  if (opt.action === "resave" || opt.action === "edit") {
    const base = opt.file.replace(/\.(xlsx|xlsm)$/, "");
    const ext = opt.file.split(".").pop();
    if (opt.action === "edit") {
      // Suntingan sel: daftar [lembar, baris, kolom, nilai]; bawaan A9 lembar pertama.
      for (const [sheet, row, col, value] of JSON.parse(opt.ops || '[[0,8,0,"Catatan SUNTING:"]]')) {
        c.setActiveSheetIndex(sheet); await quiet(600);
        c.setCellValue({ row, col }, value); await quiet(600);
      }
      if (opt.undo) { c.undo(); await quiet(); }
      report.info.after = { canUndo: c.canUndo, canRedo: c.canRedo };
    }
    if (opt.recalc) { c.recalculate(); await quiet(); }
    const t = performance.now();
    const out = await c.getXlsxBytes();
    report.info.sameBytes = !!out && out.byteLength === bytes.byteLength && new Uint8Array(bytes).every((v, i) => v === out[i]);
    report.info.exportMs = Math.round(performance.now() - t);
    if (!out) throw new Error("getXlsxBytes() null");
    await save(`${base}-${opt.tag || opt.action}.${ext}`, out);
    if (opt.show) { c.setActiveSheetIndex(+opt.show); await quiet(); }
  }
}
