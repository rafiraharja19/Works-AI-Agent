/**
 * 22.2-d sheet Add provider tiga langkah: Electron nyata, terang+gelap, 720/1280/1920, semua keadaan sheet.
 * Data SEMENTARA (WORKS_DATA_DIR sementara; provider dan model diisi lewat API backend sementara itu), port debug acak, fokus diemulasi.
 * Tidak menyentuh rahasia (Credential Manager) maupun %APPDATA%\Works: kunci "tersambung" memakai env:PATH.
 *   node test/22-2d-sheet-provider-interaksi.mjs <direktori-keluaran>
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";
import { PAGE_HELPERS } from "./ui-sweep-scenarios.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(here, "out", "22-2d");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-222d-"));
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const failures = [];
const check = (r, name, ok, detail) => {
  r[name] = detail ?? ok;
  if (!ok) failures.push(`${r.__tag} ${name}: ${JSON.stringify(detail ?? ok)}`);
};
const shot = async (n) => writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(250);
  return true;
}
async function type(sel, text) {
  await click(sel);
  await page.send("Input.insertText", { text });
  await sleep(250);
}
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
const byStart = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;


// server palsu: /v1/models menjawab 4 model (200) atau 401
const fake = (status) =>
  new Promise((resolve) => {
    const s = createServer((req, res) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(status === 200 ? JSON.stringify({ data: ["qwen2.5-coder:14b", "llama3.2:3b", "nomic-embed-text", "gemma3:12b"].map((id) => ({ id })) }) : "{}");
    });
    s.listen(0, "127.0.0.1", () => resolve({ s, url: `http://127.0.0.1:${s.address().port}/v1` }));
  });
const okSrv = await fake(200);
const badSrv = await fake(401);
const dlg = `document.querySelector('[data-sheet=provider]')`;
const dtext = () => ev(`${dlg}?.querySelector("header")?.textContent ?? null`);
const btn = (label) => `[...(${dlg} ?? document).querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)})`;
const setVal = (sel, value) =>
  ev(`(() => { const i = ${sel}; const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; s.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
const key = (k, code, vk) => Promise.all(["rawKeyDown", "keyUp"].map((type) => page.send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk })));
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
const del = (path) => ev(`(async () => (await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: "DELETE", headers: { Authorization: "Bearer " + window.works.token } })).status)()`);
async function go() {
  await ev(`location.hash = "#/settings?section=models"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Add provider")`), 20000);
  await sleep(600);
}
const pickRadio = (label) => `[...${dlg}.querySelectorAll("[role=radio]")].find((e) => e.textContent.trim().startsWith(${JSON.stringify(label)}))`;
const dlgBox = () => ev(`(() => { const r = ${dlg}.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight }; })()`);
const openSheet = async () => {
  await click(byText("button", "Add provider"));
  await waitFor(() => ev(`!!${dlg}?.querySelector("[role=radio]")`));
};

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);

  let first = true;
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      const r = (report[tag] = { __tag: tag });
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); sessionStorage.clear()`);
      if (!first) await del("/api/providers/ollama");
      first = false;
      await go();

      // ---- langkah 1 ----
      const paneBefore = await ev(`[...document.querySelectorAll("button")].filter((b) => b.getAttribute("data-variant") === "primary" && b.offsetParent).map((b) => b.textContent.trim())`);
      check(r, "primary-pane-satu", paneBefore.length === 1 && paneBefore[0] === "Add provider", paneBefore);
      check(r, "tanpa-sheet-bawaan", (await ev(`!!${dlg}`)) === false);
      await openSheet();
      r.step1 = await dtext();
      check(r, "langkah1-judul", /Step 1 of 3/.test(r.step1), r.step1);
      r.groups = await ev(`[...${dlg}.querySelectorAll("[role=radiogroup]")].map((g) => g.getAttribute("aria-label"))`);
      check(r, "grup-urutan", r.groups[0] === "On this computer" && r.groups[1] === "Cloud", r.groups);
      r.badges = await ev(`[...${dlg}.querySelectorAll("[role=radio] > span")].map((b) => b.textContent.trim()).filter(Boolean)`);
      check(r, "lencana-local-free", r.badges.includes("Local") && r.badges.includes("Free tier"), r.badges);
      check(r, "continue-mati-tanpa-pilihan", await ev(`${btn("Continue")}.disabled`));
      check(r, "primary-sheet-satu", (await ev(`[...${dlg}.querySelectorAll("button")].filter((b) => b.getAttribute("data-variant") === "primary").length`)) === 1);
      r.box1 = await dlgBox();
      check(r, "sheet-di-dalam-layar", r.box1.l >= 0 && r.box1.r <= r.box1.vw && r.box1.t >= 0 && r.box1.b <= r.box1.vh, r.box1);
      check(r, "tanpa-hscroll", !(await hscroll()));
      await shot(`langkah1-${tag}`);
      await setVal(`${dlg}.querySelector('input[type=search]')`, "gro");
      await sleep(300);
      r.count = await ev(`${dlg}.querySelector('input[type=search]').nextElementSibling.textContent`);
      check(r, "hitungan-N-of-M", /^1 of \d+$/.test(r.count), r.count);
      await shot(`cari-${tag}`);
      await setVal(`${dlg}.querySelector('input[type=search]')`, "zzzz");
      await sleep(300);
      await shot(`cari-kosong-${tag}`);
      await setVal(`${dlg}.querySelector('input[type=search]')`, "");

      // ---- cloud: langkah 2 (kunci + Get a key), lalu Esc ----
      await click(pickRadio("Groq"));
      await click(btn("Continue"));
      r.step2cloud = await dtext();
      check(r, "langkah2-cloud", /Paste your API key/.test(r.step2cloud), r.step2cloud);
      r.keyType = await ev(`${dlg}.querySelector("#provider-key")?.type`);
      check(r, "kunci-password", r.keyType === "password", r.keyType);
      r.keyLink = await ev(`${dlg}.querySelector("a")?.href`);
      check(r, "get-a-key", /groq/.test(r.keyLink ?? ""), r.keyLink);
      check(r, "continue-mati-tanpa-kunci", await ev(`${btn("Continue")}.disabled`));
      await shot(`langkah2-cloud-${tag}`);
      await key("Escape", "Escape", 27);
      await sleep(500);
      check(r, "esc-menutup", (await ev(`!!${dlg}`)) === false);

      // ---- Advanced… dan Back ----
      await openSheet();
      await click(btn("Advanced…"));
      r.adv = await dtext();
      check(r, "advanced-form-lama", /by hand/.test(r.adv ?? "") && (await ev(`!!${dlg}.querySelector('input[aria-label="ID"]')`)), r.adv);
      await shot(`advanced-${tag}`);
      await click(btn("Back"));
      check(r, "back-ke-langkah1", /Step 1 of 3/.test((await dtext()) ?? ""));

      // ---- Ollama: tidak menjawab (galat inline), ditolak (401), lalu sukses ----
      await click(pickRadio("Ollama"));
      await click(btn("Continue"));
      r.step2local = await dtext();
      check(r, "langkah2-lokal", /Check the address/.test(r.step2local ?? ""), r.step2local);
      await shot(`langkah2-lokal-${tag}`);
      await setVal(`${dlg}.querySelector("#provider-address")`, "http://127.0.0.1:9/v1");
      await click(btn("Continue"));
      await waitFor(() => ev(`!!${dlg}.querySelector("[role=alert]")`), 20000);
      r.errLocal = await ev(`${dlg}.querySelector("[role=alert]")?.textContent`);
      check(r, "galat-lokal-inline", /Nothing is answering at this address/.test(r.errLocal ?? ""), r.errLocal);
      check(r, "tetap-langkah2", /Step 2 of 3/.test((await dtext()) ?? ""));
      await shot(`galat-lokal-${tag}`);

      await setVal(`${dlg}.querySelector("#provider-address")`, badSrv.url);
      await click(btn("Continue"));
      await waitFor(() => ev(`/rejected the key/.test(${dlg}.querySelector("[role=alert]")?.textContent ?? "")`), 20000);
      r.errKey = await ev(`${dlg}.querySelector("[role=alert]")?.textContent`);
      check(r, "galat-kunci-ditolak", /rejected the key/.test(r.errKey ?? ""), r.errKey);
      await shot(`galat-kunci-${tag}`);

      await setVal(`${dlg}.querySelector("#provider-address")`, okSrv.url);
      await click(btn("Continue"));
      await waitFor(() => ev(`/Step 3 of 3/.test(${dlg}?.querySelector("header")?.textContent ?? "")`), 20000);
      r.step3 = await dtext();
      check(r, "langkah3", /offers 4 models/.test(r.step3 ?? ""), r.step3);
      r.checked = await ev(`[...${dlg}.querySelectorAll("input[type=checkbox]")].map((c) => c.checked)`);
      check(r, "tiga-pertama-tercentang", JSON.stringify(r.checked) === "[true,true,true,false]", r.checked);
      r.addLabel = await ev(`${dlg}.querySelector('button[data-variant=primary]').textContent.trim()`);
      check(r, "tombol-add-3", r.addLabel === "Add 3 models", r.addLabel);
      await shot(`langkah3-${tag}`);
      await click(btn("Back"));
      check(r, "back-ke-langkah2", /Step 2 of 3/.test((await dtext()) ?? ""));
      await click(btn("Continue"));
      await waitFor(() => ev(`/Step 3 of 3/.test(${dlg}?.querySelector("header")?.textContent ?? "")`), 20000);
      await click(btn("Add 3 models"));
      await waitFor(() => ev(`!${dlg}`), 15000);
      await sleep(900);
      r.provs = await ev(`[...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === "Providers")?.textContent`);
      check(r, "provider-baru-di-kartu", /Ollama/.test(r.provs ?? ""), r.provs);
      await click(byStart("section li > button[aria-expanded]", "llama3.2:3b"));
      r.used = await ev(`document.querySelector('[role=group][aria-label="Details of llama3.2:3b"]')?.textContent`);
      check(r, "not-used-by-any-role-yet", /Not used by any role yet/.test(r.used ?? ""), r.used);
      await shot(`hasil-${tag}`);
      const roles = await ev(`(async () => (await (await fetch(window.works.apiBase + "/api/roles", { headers: { Authorization: "Bearer " + window.works.token } })).json()).roles)()`);
      check(r, "peran-tak-tersentuh", !JSON.stringify(roles).includes("llama3.2"), roles);

      // ---- Edit provider: sheet by hand terisi ----
      await go();
      await waitFor(() => ev(`[...document.querySelectorAll("section li")].some((l) => /Ollama/.test(l.textContent))`));
      await click(`[...document.querySelectorAll("section li")].find((l) => /Ollama/.test(l.textContent)).querySelector("button")`);
      r.edit = await dtext();
      check(r, "edit-sheet-terisi", /Edit Ollama/.test(r.edit ?? "") && (await ev(`${dlg}.querySelector('input[aria-label="ID"]').value`)) === "ollama", r.edit);
      await shot(`edit-${tag}`);
      await click(btn("Cancel"));
      check(r, "edit-batal", (await ev(`!!${dlg}`)) === false);

      // ---- banner Finish setup (bila belum ada kunci di data sementara) ----
      if (width === 1280) {
        await ev(`location.hash = "#/chat"`);
        await sleep(1500);
        r.banner = await ev(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Finish setup")`);
        if (r.banner) {
          await click(byText("button", "Finish setup"));
          await sleep(1200);
          r.bannerSheet = await dtext();
          check(r, "banner-membuka-sheet", /Add a provider/.test(r.bannerSheet ?? ""), r.bannerSheet);
          await shot(`banner-sheet-${tag}`);
          await key("Escape", "Escape", 27);
        }
      }
    }
  }
} catch (e) {
  failures.push(`galat skrip: ${e?.stack ?? e}`);
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify({ failures, report }, null, 1));
  try { electron.kill(); } catch { /* sudah mati */ }
  okSrv.s.close();
  badSrv.s.close();
  console.log(failures.length ? `GAGAL (${failures.length})\n${failures.join("\n")}` : "semua pemeriksaan lulus");
  process.exit(failures.length ? 1 : 0);
}
