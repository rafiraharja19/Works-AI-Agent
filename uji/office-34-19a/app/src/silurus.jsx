import { DocxScrollViewer } from "@silurus/ooxml/docx";
import { XlsxViewer, XlsxSheetViewer } from "@silurus/ooxml/xlsx";
import { PptxScrollViewer } from "@silurus/ooxml/pptx";
import { chartEx } from "@silurus/ooxml/chart-ex";

export async function run({ bytes, opt, host, report, quiet, mark }) {
  const ext = opt.file.split(".").pop();
  const el = document.createElement("div");
  el.id = "host";
  const fill = document.createElement("div");
  fill.className = "fill";
  host.appendChild(el).appendChild(fill);
  let asyncError;
  const options = { mode: opt.mode || "main", onError: (e) => { asyncError = e; }, chartEx, background: opt.theme === "dark" ? "#1b1b1e" : "#f3f4f6", enableTextSelection: true, ...(opt.markup ? { showTrackedChanges: true, comments: true } : {}),
    ...(opt.regional ? { regionalFormat: opt.regional } : {}),
    ...(opt.sheetlimit ? { xlsxWorksheetLimits: { maxRows: 200000, maxCells: 2000000, maxOwnedUtf8Bytes: 134217728, maxJsonBytes: 268435456 } } : {}),
    ...(opt.tight ? { resourceLimits: { maxArchiveEntryBytes: 33554432, maxTotalInflatedBytes: 100663296 } } : {}) };
  let viewer;
  if (ext === "docx") viewer = new DocxScrollViewer(fill, options);
  else if (ext === "pptx") viewer = new PptxScrollViewer(fill, options);
  else if (ext === "csv") {
    const canvas = fill.appendChild(document.createElement("canvas"));
    canvas.style.cssText = "width:100%;height:100%";
    viewer = new XlsxSheetViewer(canvas, options);
  } else viewer = new XlsxViewer(fill, options);
  if (ext === "csv") await viewer.load(bytes, opt.delim ? { format: "delimited-text", delimiter: opt.delim } : { format: "csv" });
  else await viewer.load(bytes);
  if (asyncError) throw asyncError;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  mark();
  report.info = { pages: viewer.pageCount, slides: viewer.slideCount, sheets: viewer.sheetNames ?? viewer.workbook?.sheetNames, mode: viewer.mode };
  window.viewer = viewer;
  await quiet();
  if (asyncError) throw asyncError;
  report.info.partFailures = (viewer.partFailures ?? []).map((f) => `${f.kind}: ${f.message}`.slice(0, 120));
  report.info.languages = navigator.languages.join(",");
  if (opt.page) { await (viewer.scrollToPage?.(+opt.page) ?? viewer.scrollToSlide?.(+opt.page) ?? viewer.goToSheet?.(+opt.page)); await quiet(); }
}
