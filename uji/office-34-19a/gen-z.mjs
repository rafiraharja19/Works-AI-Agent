import { writeFileSync } from "node:fs";
const go = (f) => ({ note: "go", wait: 1500, js: `[...document.querySelectorAll("#host *")].filter((e) => e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY)).forEach((e) => { e.scrollTop = e.scrollHeight * ${f}; e.scrollLeft = 0; }); 1` });
const cases = [["contoh.docx", [0, 0.33, 0.66]], ["kaya.docx", [0, 0.5]], ["bom-gambar.docx", [0.15]]].map(([file, fs]) => {
  const id = "z-" + file.replace(".docx", "");
  writeFileSync(`steps-${id}.json`, JSON.stringify([{ zoom: 0.5 }, { wait: 1500, js: "1", note: "w" }, ...fs.flatMap((f, i) => [go(f), { shot: `${id}-${i}` }]), { zoom: 1 }]));
  return { id, lib: "docx", file, action: "ops", stepsFile: `steps-${id}.json`, width: 1280, height: 900, timeout: 120000 };
});
writeFileSync("cases-z.json", JSON.stringify(cases));
