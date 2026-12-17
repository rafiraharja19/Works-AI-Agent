/** Pembantu uji live 34.15-A: sambung ke Electron milik peluncur lewat CDP, panggil API, ketik di composer side chat, klik kartu. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { connectPage } from "./cdp.mjs";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const BASE = process.env.UJI_A_BASE ?? "C:/Users/user/AppData/Local/Temp/orch/uji-a";
export const SHOTS = process.env.UJI_A_SHOTS ?? "D:/Works-AI-Agent/albatross/docs/design/screenshots/fase-34-15-uji-live/a";
mkdirSync(SHOTS, { recursive: true });
export const state = () => JSON.parse(readFileSync(join(BASE, "state.json"), "utf8"));
export const mem = () => { try { return JSON.parse(readFileSync(join(BASE, "mem.json"), "utf8")); } catch { return {}; } };
export const remember = (patch) => writeFileSync(join(BASE, "mem.json"), JSON.stringify({ ...mem(), ...patch }, null, 1));
export const log = (...a) => console.log(...a);

export async function connect() {
  const page = await connectPage(state().debugPort);
  await page.send("Page.enable").catch(() => {});
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }).catch(() => {});
  const ev = (expr) => page.evaluate(expr);
  const api = (method, path, body) => ev(`(async () => {
    const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }${body === undefined ? "" : `, body: JSON.stringify(${JSON.stringify(body)})`} });
    return { status: r.status, body: await r.json().catch(() => null) };
  })()`);
  const shot = async (name) => { const { data } = await page.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(data, "base64")); log(`  [foto] ${name}`); };
  const waitFor = async (fn, timeout = 30_000, step = 300) => { const end = Date.now() + timeout; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch { /* ulangi */ } await sleep(step); } return null; };
  const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
  const clickText = (scopeSel, text) => ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(scopeSel)} + " button, " + ${JSON.stringify(scopeSel)} + " [data-option]")].find((x) => x.textContent.trim().toLowerCase().startsWith(${JSON.stringify(text.toLowerCase())})); if (!b) return false; b.click(); return true; })()`);
  const buttons = (scopeSel) => ev(`[...document.querySelectorAll(${JSON.stringify(scopeSel)} + " button, " + ${JSON.stringify(scopeSel)} + " [data-option]")].map((x) => x.textContent.trim()).filter(Boolean)`);
  const realClick = async (sel) => {
    const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
    if (!box) throw new Error("elemen tidak ada: " + sel);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  };
  const sideComposer = '[data-side-composer] [data-composer-input]';
  async function typeSide(text, files = []) {
    if (files.length) {
      // berkas dibaca di Node lalu dijatuhkan sebagai File sungguhan (nama, isi) ke composer; pemilih berkas OS tidak bisa dikemudikan lewat CDP
      for (const path of files) {
        const body = readFileSync(path, "utf8");
        await ev(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(body)}], ${JSON.stringify(path.split(/[\\/]/).pop())}, { type: "text/plain" })); const t = document.querySelector("[data-side-composer]"); for (const type of ["dragenter", "dragover", "drop"]) t.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true })); })()`);
      }
      await sleep(800);
    }
    await ev(`document.querySelector(${JSON.stringify(sideComposer)})?.focus()`);
    await page.send("Input.insertText", { text });
    await sleep(300);
    const sent = await ev(`(() => { const b = document.querySelector('[data-side-composer] button[aria-label="Send"]'); if (!b || b.disabled) return false; b.click(); return true; })()`);
    return sent;
  }
  const sideText = () => ev(`document.querySelector("[data-side-chat]")?.innerText ?? ""`);
  const sideTools = () => ev(`[...document.querySelectorAll("[data-side-chat] [data-tool-activity], [data-side-chat] [data-tool]")].map((e) => e.innerText.replace(/\\s+/g, " ").trim())`);
  return { realClick, page, ev, api, shot, waitFor, has, clickText, buttons, typeSide, sideText, sideTools };
}

export function layout({ convId, sideId, extra = [] }) {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const main = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "gemini", conversationId: convId };
  const side = { id: "tab-side", kind: "side-chat", title: "Plan check", isPinned: false, color: "green", status: "idle", conversationId: convId, sideChatId: sideId };
  return { version: 1, root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] }, groups: { g0: { id: "g0", tabs: [home, main], activeTabId: "tab-main", recentTabIds: ["tab-home", "tab-main"] }, g1: { id: "g1", tabs: [side, ...extra], activeTabId: "tab-side", recentTabIds: ["tab-side"] } }, activeGroupId: "g1", preset: "2x1", filledGroupId: null };
}

export async function openLayout(c, lay, theme = "light") {
  await c.ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), localStorage.setItem("works.uiSize","default"), localStorage.setItem("works.sidebarCollapsed","0"), localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(lay))}), (window.__worksReloading = true, location.hash = "#/chat"))`);
  await c.page.send("Page.reload");
  await c.waitFor(() => c.ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 30_000);
  await sleep(1200);
}
