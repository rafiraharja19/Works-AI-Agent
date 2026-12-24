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
  report.info = { sheets: c.sheets.map((s) => s.name), tabs: c.tabs?.map((t) => t.name), canExport: c.canExport, charts: c.charts?.length, readOnly: c.readOnly, pivots: c.pivotTables?.length };
  if (opt.page) { c.setActiveSheetIndex(+opt.page); await quiet(); }
  if (opt.action === "resave" || opt.action === "edit") {
    const base = opt.file.replace(/\.(xlsx|xlsm)$/, "");
    const ext = opt.file.split(".").pop();
    if (opt.action === "edit") {
      // Satu suntingan: A9 di lembar pertama.
      c.setCellValue({ row: 8, col: 0 }, "Catatan SUNTING:");
      await quiet();
    }
    const t = performance.now();
    const out = await c.getXlsxBytes();
    report.info.exportMs = Math.round(performance.now() - t);
    if (!out) throw new Error("getXlsxBytes() null");
    await save(`${base}-${opt.action}.${ext}`, out);
  }
}
