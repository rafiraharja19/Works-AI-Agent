import { readFileSync } from "node:fs";
import { initSync, Workbook } from "./node_modules/@extend-ai/react-xlsx/dist/duke_sheets_wasm-MYY4ZNUI.js";
initSync({ module: readFileSync("node_modules/@extend-ai/react-xlsx/dist/duke_sheets_wasm_bg.wasm") });
const cases = {
  "titik-koma-tanpa-koma": "kode;nama\r\n00127;=SUM(A1)\r\n",
  "BOM+koma": "\uFEFFkode,nama\r\nA1,dua\r\n",
  "baris-tak-rata": "a,b,c\r\n1\r\n",
  "titik-koma+BOM+CRLF": '\uFEFFkode;nama;harga;rumus\r\n00127;"Kutip ""ganda""";1.234,50;=SUM(A1)\r\n',
  "koma": 'kode,harga,rumus\r\n00127,"1.234,50",=SUM(A1)\r\n',
  "nilai": '1e5,1234567890123456,12/05/2026,2026-05-12,TRUE,+62812,  spasi  ,1.50,-0,@x,50%,"$1,200",3/4\n',
  "lf+baris-banyak": 'a,b\n"dua\nbaris",\n\n,x\n',
};
for (const [name, input] of Object.entries(cases)) {
  let out;
  try { out = Workbook.fromCsvString(input).saveCsvString(); } catch (e) { out = "ERROR " + e.message; }
  console.log(name, out === input ? "SAMA" : "BERUBAH", "\n  masuk ", JSON.stringify(input), "\n  keluar", JSON.stringify(out));
}
for (const f of ["../samples/contoh.csv", "../samples/besar.csv"]) {
  const input = readFileSync(f, "utf8"); const t = Date.now();
  let out; try { out = Workbook.fromCsvString(input).saveCsvString(); } catch (e) { out = "ERROR " + e.message.slice(0, 90); }
  console.log(f, out === input ? "SAMA" : "BERUBAH", input.length, out.length, Date.now() - t, "ms", JSON.stringify(out.slice(0, 160)));
}
