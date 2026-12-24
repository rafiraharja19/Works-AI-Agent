import { writeFileSync } from "node:fs";
const ex = (note, cmd) => ({ note, js: `JSON.stringify(window.__ed.exec(${cmd}))` });
const paste = (html, text) => ({ note: "paste", js: `(() => { const d = new DataTransfer(); d.setData("text/html", ${JSON.stringify(html)}); d.setData("text/plain", ${JSON.stringify(text)}); const e = new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); return { tag: document.activeElement.tagName + "." + document.activeElement.className, prevented: e.defaultPrevented }; })()` });
const labels = `JSON.stringify([...document.querySelectorAll("#host button,[role=menuitem]")].map((b) => b.getAttribute("aria-label") || b.textContent.trim()).filter(Boolean))`;
const evil = '<meta charset="utf-8"><p><b>TEMPELTEBAL</b> <i>miring</i> <a href="javascript:window.__pwn=1">tautanjahat</a> <a href="https://jahat.invalid/x">tautanluar</a></p><script>window.__pwn=2</script><img src="https://jahat.invalid/p.png" onerror="window.__pwn=3"><img src=x onerror="window.__pwn=4"><iframe src="https://jahat.invalid/f"></iframe><style>@import url(https://jahat.invalid/c.css); body{background:url(https://jahat.invalid/b.png)}</style><ul><li>butirtempel</li></ul><table><tr><td>seltempel</td><td>dua</td></tr></table>';
const main = [
  { note: "labels", js: labels },
  { click: "Paragraf" }, { type: "Halo é ñ 😀 👨‍👩‍👧‍👦 🇮🇩 " }, { save: "op-1ketik.docx" },
  { key: "Backspace", n: 4 }, { save: "op-2hapus.docx" },
  { chars: "Ketik tombol biasa. " }, { save: "op-3tombol.docx" },
  { key: "z", mods: ["control"], n: 3 }, { save: "op-4undo.docx" },
  { key: "y", mods: ["control"], n: 3 }, { save: "op-5redo.docx" },
  { click: "merah" }, { key: "Home" }, { key: "End", mods: ["shift"] }, { key: "b", mods: ["control"] }, { save: "op-6tebal.docx" },
  { click: "terpasang" }, ex("list", '{ type: "toggleList", kind: "bullet" }'), { save: "op-7daftar.docx" },
  { click: "Pendahuluan" }, { key: "End" }, { key: "Return" }, ex("table", '{ type: "insertTable", rows: 2, cols: 3 }'), { type: "selsatu" }, { key: "Tab" }, { type: "seldua" }, { save: "op-8tabel.docx" },
  { click: "Laporan" }, { key: "End" }, { note: "image", js: `(async () => { const data = new Uint8Array(await (await fetch("/samples/gambar.png")).arrayBuffer()); const x = await window.__ed.getEditor().executeImageCommand({ type: "insertImage", data, mime: "image/png", widthPoints: 144, heightPoints: 81 }); return JSON.stringify(x); })()` }, { wait: 1500, save: "op-9gambar.docx" },
  { click: "Paragraf" }, paste(evil, "teks polos tempel"), { wait: 3000, save: "op-10tempel.docx" },
  { note: "after", js: `JSON.stringify({ pwn: window.__pwn ?? null, iframes: document.querySelectorAll("iframe").length, extImg: [...document.querySelectorAll("img")].map((i) => i.src).filter((s) => /jahat/.test(s)), jsLinks: [...document.querySelectorAll("a[href^='javascript']")].length })` },
  { shot: "ops-akhir" },
  { note: "insertmenu", js: `(async () => { const b = [...document.querySelectorAll("#host button")].find((x) => x.textContent.trim() === "Insert"); for (const t of ["pointerdown","mousedown","pointerup","mouseup","click"]) b.dispatchEvent(new (t.startsWith("pointer") ? PointerEvent : MouseEvent)(t, { bubbles: true, button: 0 })); await new Promise((r) => setTimeout(r, 600)); return JSON.stringify([...document.querySelectorAll("[role^=menuitem]")].map((x) => x.textContent.trim() + (x.getAttribute("aria-disabled") === "true" || x.disabled ? " (off)" : ""))); })()` },
  { shot: "ops-menu" },
  { key: "Escape" },
  { note: "fileinput", js: `JSON.stringify([...document.querySelectorAll("input[type=file]")].map((i) => i.accept))` },
];
writeFileSync("steps-main.json", JSON.stringify(main));
writeFileSync("cases-ops.json", JSON.stringify([{ id: "ops", lib: "docx", file: "contoh.docx", action: "ops", stepsFile: "steps-main.json", width: 1280, height: 900, timeout: 120000 }]));
