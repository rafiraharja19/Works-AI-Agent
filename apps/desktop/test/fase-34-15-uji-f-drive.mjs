/**
 * Fase 34.15 uji live kategori F (langkah 29-30): menyambung ke Electron yang dinyalakan fase-34-15-uji-f-launch.mjs lewat CDP.
 *   node fase-34-15-uji-f-drive.mjs <state-dir> <fase> <folder-bukti> [argumen fase]
 * Fase: setup | probe | send <berkas-prompt> [ms] | eval <berkas-js> | shot <nama>
 * Skrip ini hanya alat bantu interaktif; hasil resmi ada di docs/status/fase-34-15-uji-live-f.md.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [state, phase, outDir, ...rest] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const port = Number(readFileSync(join(state, "port.txt"), "utf8"));
const workFolder = join(here, "out", "kerja-f");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await connectPage(port);
await page.send("Runtime.enable");
await page.send("Page.enable");
await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
const ev = (e) => page.evaluate(e);
const api = (method, path, body) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }${body === undefined ? "" : `, body: ${JSON.stringify(JSON.stringify(body))}`} }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);
const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
async function waitFor(fn, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch { /* ulangi */ }
    await sleep(200);
  }
  return null;
}
const key = (k, code, vk) => page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk }).then(() => page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk }));

if (phase === "setup") {
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  const models = await api("GET", "/api/models");
  console.log("models:", JSON.stringify(models.body).slice(0, 1500));
  const conv = await api("POST", "/api/conversations");
  console.log("conv:", conv.status, JSON.stringify(conv.body).slice(0, 200));
  const id = conv.body.id ?? conv.body.conversation?.id;
  writeFileSync(join(state, "conv.txt"), id);
  console.log("wf:", JSON.stringify(await api("PUT", `/api/conversations/${id}/work-folder`, { path: workFolder })));
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${id}`)}`);
  await page.send("Page.reload");
  await sleep(3000);
  await shot("setup");
} else if (phase === "model") {
  const id = readFileSync(join(state, "conv.txt"), "utf8");
  console.log(JSON.stringify(await api("PUT", `/api/conversations/${id}/model`, { model: rest[0] })));
} else if (phase === "send") {
  const text = readFileSync(rest[0], "utf8");
  await ev(`document.querySelector('[data-composer-input]')?.focus()`);
  await page.send("Input.insertText", { text });
  await sleep(300);
  await key("Enter", "Enter", 13);
  console.log("terkirim");
} else if (phase === "type") {
  // type <teks>: ketik ke terminal xterm aktif lalu Enter
  await ev(`document.querySelector('[data-terminal-pane] .xterm-helper-textarea')?.focus()`);
  await page.send("Input.insertText", { text: rest[0] });
  await sleep(300);
  await key("Enter", "Enter", 13);
  console.log("diketik");
} else if (phase === "allow") {
  // Klik tombol "Allow..." selama ada; berhenti saat tidak ada tombol Stop dan tidak ada kartu izin.
  const end = Date.now() + Number(rest[0] ?? 120000);
  while (Date.now() < end) {
    const clicked = await ev(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Allow( once)?$/.test(x.textContent.trim())); if (!b) return null; b.click(); return b.textContent.trim(); })()`);
    if (clicked) console.log("klik", clicked);
    const busy = await ev(`!!document.querySelector('button[aria-label="Stop"], button[aria-label*="Stop"]')`);
    if (!clicked && !busy) { await sleep(1500); if (!(await ev(`!!document.querySelector('button[aria-label*="Stop"]')`))) break; }
    await sleep(800);
  }
  await shot("allow-akhir");
} else if (phase === "click") {
  // click <selektor-css> [teks]: klik mouse nyata di tengah elemen pertama yang cocok (teks persis bila diberikan)
  const [sel, text] = rest;
  const pt = await ev(`(() => { const els = [...document.querySelectorAll(${JSON.stringify(sel)})]; const el = ${text ? `els.find((x) => x.textContent.trim().startsWith(${JSON.stringify(text)}))` : "els[0]"}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pt) { console.log("tidak ada"); process.exit(2); }
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pt.x, y: pt.y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pt.x, y: pt.y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pt.x, y: pt.y, button: "left", buttons: 0, clickCount: 1 });
  console.log("klik", JSON.stringify(pt));
} else if (phase === "mouse") {
  // mouse drag|rclick <jsfile>: jsfile mengembalikan {x1,y1,x2,y2}; drag = tekan di (x1,y1), geser ke (x2,y2); rclick = klik kanan di (x1,y1)
  const [mode, file] = rest;
  const pt = await ev(readFileSync(file, "utf8"));
  const m = (type, x, y, button, buttons, clickCount) => page.send("Input.dispatchMouseEvent", { type, x, y, button, buttons, clickCount });
  if (mode === "drag") {
    await m("mouseMoved", pt.x1, pt.y1, "none", 0, 0);
    await m("mousePressed", pt.x1, pt.y1, "left", 1, 1);
    for (let i = 1; i <= 8; i++) await m("mouseMoved", pt.x1 + ((pt.x2 - pt.x1) * i) / 8, pt.y1 + ((pt.y2 - pt.y1) * i) / 8, "left", 1, 0);
    await m("mouseReleased", pt.x2, pt.y2, "left", 0, 1);
  } else {
    await m("mouseMoved", pt.x1, pt.y1, "none", 0, 0);
    await m("mousePressed", pt.x1, pt.y1, "right", 2, 1);
    await m("mouseReleased", pt.x1, pt.y1, "right", 0, 1);
  }
  console.log(mode, JSON.stringify(pt));
} else if (phase === "eval") {
  console.log(JSON.stringify(await ev(readFileSync(rest[0], "utf8"))));
} else if (phase === "shot") {
  await shot(rest[0]);
}
process.exit(0);
