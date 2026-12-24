import { writeFileSync } from "node:fs";
const c = (id, file, ops, extra = {}) => ({ id, lib: "xlsx", file, action: "api", tag: id, ops: JSON.stringify(ops), ...extra });
const at = (row, col) => ({ row, col });
const html = '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><style>td{mso-number-format:General}.xl65{font-weight:700;background:#FFFF00;mso-number-format:"\\@"}.xl66{mso-number-format:"0\\.00"}</style></head><body><table><tr><td class="xl65">00127</td><td class="xl66" x:num="1234.5">1234.50</td></tr><tr><td x:num>7</td><td x:num="14" x:fmla="=A2*2">14</td></tr></table></body></html>';
const types = ["00127", "1.234,50", "1,234.50", "12/05/2026", "true", "1234567890123456", "1e5", "  spasi  ", "=A1+1", "'=A1", "@x", "-"];
writeFileSync("cases-x-ops.json", JSON.stringify([
  c("op-format", "kaya.xlsx", [["sheet", 0], ["setCellStyle", at(1, 1), { font: { bold: true, color: { colorType: "rgb", hex: "FF0000" } }, fill: { fillType: "solid", color: { colorType: "rgb", hex: "00FF00" } }, alignment: { horizontal: "center" } }], ["setCellStyle", at(1, 2), { numberFormat: { formatType: "custom", formatString: "0.000" } }]]),
  c("op-sheet", "kaya.xlsx", [["addSheet", "Baru"], ["state"], ["setCellValue", at(0, 0), "isi baru"], ["setCellFormula", at(1, 0), "=SUM(Input!C2:C5)"], ["state"]]),
  c("op-textcode", "kaya.xlsx", [["sheet", 0], ["setCellValue", at(1, 0), "00999"], ["selectCell", at(2, 0)], ["paste", html, "00127\r\n"]]),
  c("op-style-only", "kaya.xlsx", [["sheet", 0], ["setCellStyle", at(1, 1), { font: { bold: true } }]]),
  c("op-formula-only", "kaya.xlsx", [["sheet", 0], ["setCellFormula", at(7, 0), "=C2+1"]]),
  c("op-rows", "sederhana.xlsx", [["insertRows", 1, 1], ["deleteRows", 1, 1], ["insertColumns", 0, 1], ["deleteColumns", 0, 1]]),
  c("op-types", "sederhana.xlsx", types.map((v, i) => ["setCellValue", at(i + 4, 0), v])),
  c("op-paste", "sederhana.xlsx", [["selectCell", at(4, 0)], ["paste", html, "00127\t1234.50\r\n7\t14\r\n"], ["state"]]),
  c("op-undo", "kaya.xlsx", [["sheet", 0], ["setCellValue", at(1, 2), "111"], ["setCellValue", at(2, 2), "222"], ["setCellStyle", at(1, 1), { font: { bold: true } }], ["undo"], ["undo"], ["undo"], ["state"]]),
  c("op-redo", "sederhana.xlsx", [["setCellValue", at(0, 0), "111"], ["setCellValue", at(1, 0), "222"], ["undo"], ["undo"], ["redo"], ["redo"], ["state"]]),
  c("op-protect", "kaya.xlsx", [["sheet", 4], ["setCellValue", at(0, 0), "DIUBAH"], ["selectCell", at(0, 0)], ["state"]], { show: "4" }),
  c("op-merge-filter", "kaya.xlsx", [["sheet", 2], ["setCellValue", at(0, 0), "Judul baru"], ["sheet", 3], ["setCellValue", at(1, 1), "99"]]),
  { id: "ui-ketik", lib: "xlsx", file: "sederhana.xlsx", action: "ui", stepsFile: "steps-x-ui.json", tag: "ui-ketik" },
]));
writeFileSync("steps-x-ui.json", JSON.stringify([
  { xy: [124, 177], count: 2, wait: 600 }, { shot: "ui-editor" }, { key: "A", mods: ["control"] }, { chars: "500" }, { key: "Return", wait: 800 }, { shot: "ui-sesudah" }, { save: "ui-1.xlsx" },
  { key: "Z", mods: ["control"], wait: 800 }, { save: "ui-2.xlsx" }, { key: "Y", mods: ["control"], wait: 800 }, { save: "ui-3.xlsx" },
  { xy: [124, 225] }, { chars: "77" }, { key: "Return", wait: 800 }, { save: "ui-4.xlsx" }, { xy: [124, 201], button: "right", wait: 800 }, { shot: "ui-menu" },
]));
