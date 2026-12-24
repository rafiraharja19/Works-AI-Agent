import { writeFileSync } from "node:fs";
const at = (row, col) => ({ row, col });
const c = (id, file, ops) => ({ id, lib: "xlsx", file, action: "api", ops: JSON.stringify(ops), tag: id });
const bold = ["setCellStyle", at(1, 1), { font: { bold: true } }];
writeFileSync("cases-x-ops2.json", JSON.stringify([
  c("op-bold-contoh", "contoh.xlsx", [["sheet", 0], bold]),
  c("op-bold-sederhana", "sederhana.xlsx", [bold]),
  c("op-bold-xlsm", "contoh-makro-dasar.xlsm", [["sheet", 0], bold]),
  c("op-merge-only", "kaya.xlsx", [["sheet", 0], ["selectRange", { start: at(6, 0), end: at(6, 1) }], ["mergeSelection"], ["state"]]),
  c("op-hide-only", "kaya.xlsx", [["sheet", 0], ["hideRows", 6, 1], ["state"]]),
  { id: "ui-rumus", lib: "xlsx", file: "sederhana.xlsx", action: "ui", stepsFile: "steps-x-ui2.json", tag: "ui-rumus" },
]));
writeFileSync("steps-x-ui2.json", JSON.stringify([
  { xy: [124, 177], count: 2, wait: 600 }, { key: "A", mods: ["control"] }, { chars: "=A1+A2" }, { key: "Return", wait: 800 }, { shot: "ui-rumus" }, { save: "ui-f.xlsx" },
  { xy: [124, 225], count: 2, wait: 600 }, { key: "A", mods: ["control"] }, { chars: "00127" }, { key: "Return", wait: 800 }, { save: "ui-z.xlsx" },
]));
