import { writeFileSync } from "node:fs";
const s = (id, file, extra = {}) => ({ id, lib: "silurus", file, ...extra });
const view = [
  ...[0, 1, 2].map((p) => s(`v-docx-p${p}`, "contoh.docx", { page: String(p), width: 700, height: 1040 })),
  s("v-xlsx-data", "contoh.xlsx", { page: "1" }), s("v-xlsx-pivot", "contoh.xlsx", { page: "2" }),
  s("v-pptx-a", "contoh.pptx", { width: 900, height: 1040 }), s("v-pptx-b", "contoh.pptx", { page: "2", width: 900, height: 1040 }),
  s("v-csv-nodelim", "contoh.csv"),
  s("v-docx-dark", "contoh.docx", { theme: "dark" }), s("v-xlsx-dark", "contoh.xlsx", { theme: "dark" }),
  ...["docx", "xlsx", "pptx"].map((e) => s(`w-${e}`, `contoh.${e}`, { mode: "worker" })),
  s("v-ttd-docx", "ttd.docx"), s("v-ttd-xlsx", "ttd.xlsx"), s("v-makro", "makro.xlsm"),
];
const big = ["besar.docx", "raksasa.docx", "besar.xlsx", "besar.pptx", "besar.csv"];
const bad = ["docx", "xlsx", "pptx"].flatMap((e) => [`rusak-potong.${e}`, `rusak-xml.${e}`]);
const bomb = ["bom-xml.docx", "bom-xml.xlsx", "bom-xml.pptx", "bom-pojok.xlsx", "bom-gambar.docx"];
const stress = [...big, ...bad, ...bomb].flatMap((f) => ["main", "worker"].map((mode) => s(`${mode}-${f}`, f, { mode, ...(f.endsWith(".csv") ? { delim: ";" } : {}) })));
writeFileSync("cases-view.json", JSON.stringify(view));
writeFileSync("cases-stress.json", JSON.stringify(stress));
console.log(view.length, stress.length);
