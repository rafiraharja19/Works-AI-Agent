import { createRoot } from "react-dom/client";
import { createRef } from "react";
import { DocxEditor } from "@docx-editor.dev/react";
import "@docx-editor.dev/core/styles/editor.css";

export async function run({ bytes, opt, host, report, quiet, mark, save }) {
  const el = host.appendChild(document.createElement("div"));
  el.id = "host";
  const ref = createRef();
  let editor;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`onReady tidak datang: ${el.innerText.slice(0, 200)}`)), +(opt.wait || 45000));
    createRoot(el).render(
      <DocxEditor ref={ref} document={new Uint8Array(bytes.slice(0))} fonts={[]} mode={opt.action === "view" || !opt.action ? "view" : "edit"} colorMode={opt.theme || "light"}
        author="Penguji" onReady={(e) => { editor = e; clearTimeout(timer); resolve(); }} onFontError={(e) => console.log(`FONTERR ${JSON.stringify(String(e?.message ?? e))}`)} />,
    );
  });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  mark();
  await quiet();
  report.info = { pages: document.querySelectorAll("[data-page-number],[data-page-index]").length };
  const [base, ext] = opt.file.split(".");
  if (opt.action === "resave" || opt.action === "edit") {
    if (opt.action === "edit") {
      // Satu suntingan: ketik lewat papan ketik sungguhan (diminta ke proses utama).
      console.log('TYPE " SUNTING"');
      await new Promise((r) => setTimeout(r, 2500));
      report.info.typed = document.body.innerText.includes("SUNTING");
    }
    let t = performance.now();
    const out = await ref.current.save();
    report.info.saveMs = Math.round(performance.now() - t);
    if (!out) throw new Error("save() null");
    await save(`${base}-${opt.action}.${ext}`, out);
  }
  if (opt.action === "ops") {
    window.__ed = ref.current;
    window.__save = async (name) => save(name, await ref.current.save());
    console.log("STEPS");
    await new Promise((r) => { window.__done = r; });
  }
  if (opt.page) { const pages = document.querySelectorAll("[data-page-number],[data-page-index]"); pages[+opt.page]?.scrollIntoView(); await quiet(); }
}
