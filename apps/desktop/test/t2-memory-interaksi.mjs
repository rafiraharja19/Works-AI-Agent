/**
 * Uji interaksi T2a (halaman Memory) di Electron nyata lewat CDP: daftar 0/3/12, Suggested, cari dan saring, rincian
 * (ubah, peringatan belum disimpan, hapus), tautan lama, Ctrl+3, hasil Search, sidebar, dan foto. Data SEMENTARA.
 *
 *   node test/t2-memory-interaksi.mjs   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-t2m-"));
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(join(desktopDir, "package.json"))("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = join(repoRoot, "docs", "design", "screenshots", "t2-memory");
mkdirSync(outDir, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); // hanya jeda antar-polling
async function waitFor(fn, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(100);
  }
  return null;
}
const until = (expression, timeout) => waitFor(() => ev(expression), timeout);
const q = (value) => JSON.stringify(value);
const main = `document.querySelector("main")`;
const mainHas = (text) => `(${main}?.innerText ?? "").includes(${q(text)})`;
const byText = (selector, text, root = "document") => `[...${root}.querySelectorAll(${q(selector)})].find((e) => e.innerText.trim() === ${q(text)})`;
const rows = `[...document.querySelectorAll('[data-testid="saved-memories"] button')].filter((b) => !b.innerText.startsWith("New memory") && !b.innerText.startsWith("Show "))`;
const rowWith = (text) => `${rows}.find((b) => b.innerText.includes(${q(text)}))`;
const dialog = `document.querySelector('[role="alertdialog"], [role="dialog"]')`;

/** Klik tetikus sungguhan di tengah elemen (menu Radix membuka pada pointerdown). */
async function click(expression) {
  const probe = `(() => { const e = ${expression}; if (!e || e.disabled) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return r.width && e.contains(document.elementFromPoint(x, y)) ? { x, y } : null; })()`;
  // kotak harus diam dua kali berturut-turut (lebar sidebar dan dialog beranimasi)
  let last = "";
  const box = await waitFor(async () => {
    const next = await ev(probe);
    const stable = next && JSON.stringify(next) === last;
    last = JSON.stringify(next);
    return stable ? next : null;
  });
  if (!box) throw new Error(`tidak bisa diklik: ${expression}`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...box, button: "left", clickCount: 1 });
}
async function key(name, code, vk, modifiers = 0) {
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, modifiers, key: name, code, windowsVirtualKeyCode: vk });
}
async function type(expression, text) {
  await click(expression);
  await ev(`${expression}.select()`);
  if (text) await page.send("Input.insertText", { text });
  else await key("Backspace", "Backspace", 8);
}
const api = (method, path, body) =>
  ev(`fetch(window.works.apiBase + ${q(path)}, { method: ${q(method)}, headers: { "Content-Type": "application/json", ...(window.works.token ? { Authorization: "Bearer " + window.works.token } : {}) }${body ? `, body: ${q(JSON.stringify(body))}` : ""} }).then(async (r) => ({ status: r.status, data: await r.json() }))`);
const size = (width, height = 800) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const noOverflow = () => ev(`document.documentElement.scrollWidth <= innerWidth && (${main}?.scrollWidth ?? 0) <= (${main}?.clientWidth ?? 0) + 1`);
async function reload() {
  await page.send("Page.reload");
  await until(`document.readyState === "complete" && !!${main}?.querySelector("h1")`, 30_000);
}
async function go(hash) {
  await ev(`location.hash = ${q(hash)}`);
}
async function shot(name) {
  await ev(`document.activeElement?.blur(), ${main}.querySelectorAll("*").forEach((e) => e.scrollTop && (e.scrollTop = 0))`);
  await ev(`new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))`);
  writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
}

const SEED = `
import sqlite3, json, sys
con = sqlite3.connect(sys.argv[1], timeout=30)
for kind, text in (("web", "Prefers invoices as PDF, sent on the 1st"), ("attachment", "Uses the blue project template")):
    con.execute("INSERT INTO learning_proposals (kind, trigger_kind, payload, status) VALUES ('memory', 'success', ?, 'pending')", (json.dumps({"content": text, "kind": "preference", "importance": 4, "reason": "untrusted_source", "source_kind": kind}),))
con.commit()
`;
const MEMORIES = [
  ["Prefers short answers in Indonesian", "preference", 5],
  ["Works at a small design studio", "fact", 4],
  ["Sends the weekly report every Friday afternoon", "procedure", 3],
  ["The main project is the Atlas website redesign", "fact", 4],
  ["Uses Figma for every mockup", "preference", 3],
  ["Has a standup every morning at 09:30", "episode", 2],
  ["Keeps invoices in the Finance folder", "procedure", 3],
  ["Lives in the Jakarta time zone", "fact", 4],
  ["Likes tables more than long paragraphs", "preference", 3],
  ["The Atlas launch is planned for March", "episode", 5],
  ["Backs up the client folder before any cleanup", "procedure", 4],
  ["Prefers meetings after lunch", "preference", 2],
];

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await size(1280);
  await until(`!!window.works?.apiBase && document.readyState === "complete"`, 60_000);
  await ev(`(localStorage.setItem("works.theme", "light"), window.works.desktop.setTheme("light"))`);
  await go("#/memory");
  await reload();

  console.log("\n== daftar 0, 3, 12 ==");
  check("0 memori: keadaan kosong", !!(await until(mainHas("No memories yet."))), await ev(`${main}.innerText.split(String.fromCharCode(10)).join(" ").slice(0, 200)`));
  check("0 memori: baris New memory ada", await ev(`!!${byText("button", "New memory")}`));
  check("0 memori: tidak ada kartu Suggested", !(await ev(mainHas("Suggested memories"))));

  for (const [content, kind, importance] of MEMORIES.slice(0, 3)) await api("POST", "/api/memories", { content, kind, importance });
  await reload();
  check("3 memori: tiga baris, hitungan 3 of 3", !!(await until(`${rows}.length === 3 && ${mainHas("3 of 3")}`)));
  check("3 memori: tanpa tombol Show all", !(await ev(`${main}.innerText.includes("Show all")`)));

  for (const [content, kind, importance] of MEMORIES.slice(3)) await api("POST", "/api/memories", { content, kind, importance });
  await reload();
  check("12 memori: lima baris dan Show all 12", !!(await until(`${rows}.length === 5 && !!${byText("button", "Show all 12")}`)));
  await click(byText("button", "Show all 12"));
  check("Show all menampilkan 12 baris", !!(await until(`${rows}.length === 12`)));
  await click(byText("button", "Show less"));
  check("Show less kembali ke 5", !!(await until(`${rows}.length === 5`)));

  console.log("\n== Suggested ==");
  execFileSync(python, ["-I", "-c", SEED, join(dataDir, "works.db")], { stdio: "pipe", env });
  await reload();
  check("dua usulan tampil di Memory", !!(await until(`${mainHas("Suggested memories")} && ${mainHas("Prefers invoices as PDF")} && ${mainHas("Uses the blue project template")}`)));

  console.log("\n== foto ==");
  for (const [theme, width, name] of [["light", 1280, "memory-light-1280"], ["dark", 1280, "memory-dark-1280"], ["light", 720, "memory-light-720"], ["tasku-light", 1280, "memory-cream-1280"]]) {
    await size(width);
    await ev(`(localStorage.setItem("works.theme", ${q(theme)}), window.works.desktop.setTheme(${q(theme)}))`);
    await reload();
    await until(`${rows}.length === 5 && ${mainHas("Suggested memories")}`);
    check(`${name}: data-theme ${theme}`, (await ev(`document.documentElement.dataset.theme`)) === theme, await ev(`getComputedStyle(document.body).backgroundColor`));
    check(`${name}: tanpa gulir horizontal`, await noOverflow());
    const gaps = await ev(`(() => { const box = (e) => e.getBoundingClientRect(); const head = [...${main}.querySelectorAll("h2")]; const at = (t) => box(head.find((h) => h.innerText === t)).top; return [at("Suggested memories") - box(${main}.querySelector("h1 + p")).bottom, at("Saved memories") - box(${main}.querySelector('input[aria-label="Search memories"]')).bottom]; })()`);
    check(`${name}: kedua grup berjarak (mockup 36 dan 20 px)`, gaps[0] >= 30 && gaps[1] >= 16, gaps.map(Math.round).join(" / "));
    await shot(name);
    if (theme !== "tasku-light") {
      await click(rowWith("Prefers meetings after lunch"));
      await until(mainHas("Delete memory"));
      check(`${name} rincian: tanpa gulir horizontal`, await noOverflow());
      await shot(name.replace("memory-", "memory-detail-"));
      await go("#/memory");
      await until(`${rows}.length === 5`);
    }
  }
  await size(720, 600);
  check("720x600: tanpa gulir horizontal", await noOverflow());
  await size(1280);
  await ev(`(localStorage.setItem("works.theme", "light"), window.works.desktop.setTheme("light"))`);
  await reload();

  await click(byText("button", "Approve", main));
  check("Approve: usulan tinggal satu, memori jadi 13", !!(await until(`${main}.innerText.includes("13 of 13") && [...${main}.querySelectorAll("button")].filter((b) => b.innerText === "Approve").length === 1`)));
  await click(byText("button", "Reject", main));
  check("Reject: kartu Suggested hilang, memori tetap 13", !!(await until(`!${mainHas("Suggested memories")} && ${mainHas("13 of 13")}`)));
  const saved = (await api("GET", "/api/memories?limit=500")).data.memories;
  check("backend: 13 memori, satu dari usulan", saved.length === 13 && saved.filter((m) => /blue project template|invoices as PDF/.test(m.content)).length === 1);

  console.log("\n== cari dan saring ==");
  const search = `document.querySelector('input[aria-label="Search memories"]')`;
  await type(search, "Atlas");
  check("cari Atlas: dua hasil", !!(await until(`${mainHas("Matching memories")} && ${rows}.length === 2`)));
  await type(search, "zzzz-none");
  check("cari tanpa hasil: Nothing matches", !!(await until(mainHas("Nothing matches."))));
  await click(byText("button", "Clear search"));
  check("Clear search memulihkan daftar", !!(await until(`${rows}.length === 5 && ${search}.value === ""`)));
  await click(`document.querySelector('main button[aria-label="Type"]')`);
  await click(byText('[role="menuitemradio"]', "Fact"));
  check("saring Fact: tiga baris, 3 of 13", !!(await until(`${rows}.length === 3 && ${mainHas("3 of 13")}`)));

  console.log("\n== keadaan daftar bertahan (N-9) ==");
  await click(rowWith("Jakarta time zone"));
  await until(`location.hash.startsWith("#/memory/")`);
  await click(byText("nav[aria-label=Breadcrumb] button", "Memory"));
  check("kembali lewat breadcrumb: saringan bertahan", !!(await until(`location.hash === "#/memory" && ${mainHas("3 of 13")}`)));
  await click(`document.querySelector('main button[aria-label^="Type"]')`);
  await click(byText('[role="menuitemradio"]', "All types"));
  await until(mainHas("13 of 13"));

  console.log("\n== ubah, peringatan belum disimpan, hapus ==");
  await type(search, "Figma");
  await click(rowWith("Figma"));
  const box = `document.querySelector("main textarea")`;
  await until(`!!${box}`);
  await type(box, "Uses Penpot for every mockup");
  await click(byText("nav[aria-label=Breadcrumb] button", "Memory"));
  check("pindah dengan isian belum disimpan: dialog", !!(await until(`(${dialog}?.innerText ?? "").includes("Discard unsaved changes?")`)));
  await click(byText("button", "Cancel", dialog));
  check("Cancel: tetap di rincian, isian utuh", !!(await until(`!${dialog} && ${box}?.value === "Uses Penpot for every mockup"`)));
  await click(byText("button", "Save changes"));
  check("Save changes: kembali ke daftar tanpa dialog", !!(await until(`location.hash === "#/memory" && !${dialog}`)));
  check("backend: isi berubah", (await api("GET", "/api/memories?limit=500")).data.memories.some((m) => m.content === "Uses Penpot for every mockup"));
  await type(search, "Penpot");
  await click(rowWith("Penpot"));
  await click(byText("button", "Delete memory"));
  check("Delete: dialog bertanya", !!(await until(`(${dialog}?.innerText ?? "").includes("Delete memory?")`)));
  await click(byText("button", "Delete", dialog));
  check("Delete: kembali ke daftar", !!(await until(`location.hash === "#/memory"`)));
  check("backend: 12 memori", (await api("GET", "/api/memories?limit=500")).data.memories.length === 12);
  await until(`!${dialog}`);
  await type(search, "");
  check("kolom cari kosong lagi", !!(await until(`${search}.value === "" && ${rows}.length === 5`)), await ev(`location.hash + " " + ${search}?.value`));

  await click(byText("button", "New memory"));
  check("New memory membuka halaman baru", !!(await until(`location.hash === "#/memory/new"`)), await ev(`location.hash`));
  await type(box, "Draft that is thrown away");
  await key("2", "Digit2", 50, 2);
  check("Ctrl+2 dengan isian: dialog", !!(await until(`(${dialog}?.innerText ?? "").includes("Discard unsaved changes?")`)));
  await click(byText("button", "Discard", dialog));
  check("Discard: pindah ke Inbox", !!(await until(`location.hash.startsWith("#/inbox")`)));

  console.log("\n== Ctrl+3, tautan lama, Search ==");
  await until(`!${dialog}`);
  await key("3", "Digit3", 51, 2);
  check("Ctrl+3 membuka Memory", !!(await until(`location.hash === "#/memory"`)));
  for (const [old, next] of [["#/knowledge", "#/memory"], ["#/knowledge?tab=memory", "#/memory"], ["#/knowledge?tab=skills", "#/skills-tools"], ["#/knowledge?tab=catalog", "#/skills-tools"]]) {
    await go("#/chat");
    await until(`location.hash.startsWith("#/chat")`);
    await go(old);
    check(`${old} → ${next}`, !!(await until(`location.hash.startsWith(${q(next)})`)), await ev(`location.hash`));
  }
  await go("#/chat");
  await key("k", "KeyK", 75, 2);
  await type(`document.querySelector('input[aria-controls="history-search-results"]')`, "Jakarta");
  await click(`[...document.querySelectorAll('#history-search-results [role="option"]')].find((o) => o.innerText.includes("Jakarta"))`);
  check("hasil Search membuka memorinya", !!(await until(`location.hash.startsWith("#/memory/") && ${box}?.value === "Lives in the Jakarta time zone"`)), await ev(`location.hash`));

  console.log("\n== sidebar ==");
  const sideLink = `document.querySelector('#app-sidebar a[href$="/memory"]')`;
  await go("#/chat");
  check("lebar: baris Memory dan Skills & tools", !!(await until(`${sideLink}?.innerText.includes("Memory") && document.querySelector("#app-sidebar").innerText.includes("Skills & tools")`)));
  await click(sideLink);
  check("lebar: klik Memory, baris aktif", !!(await until(`location.hash === "#/memory" && ${sideLink}.getAttribute("aria-current") === "page"`)), await ev(`location.hash + " " + ${sideLink}.outerHTML.slice(0, 200) + " | at=" + (() => { const r = ${sideLink}.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.outerHTML.slice(0, 120); })()`));
  await click(`document.querySelector('button[aria-label="Collapse sidebar"]')`);
  await go("#/chat");
  check("rail: ikon Memory ada", !!(await until(`document.querySelector("#app-sidebar").dataset.sidebarMode === "rail" && !!${sideLink}`)));
  await click(sideLink);
  check("rail: klik ikon membuka Memory", !!(await until(`location.hash === "#/memory"`)), await ev(`location.hash + " " + document.querySelector("#app-sidebar").dataset.sidebarMode + " " + JSON.stringify(${sideLink}.getBoundingClientRect())`));
  await click(`document.querySelector('button[aria-label="Expand sidebar"]')`);
  await size(720);
  await go("#/inbox");
  await click(`document.querySelector('button[aria-label="Toggle sidebar"]')`);
  const drawerLink = `[...document.querySelectorAll('a[href$="/memory"]')].find((a) => a.getBoundingClientRect().width > 0)`;
  await click(drawerLink);
  check("720: laci sidebar membuka Memory", !!(await until(`location.hash === "#/memory"`)));
  check("720: tanpa gulir horizontal", await noOverflow());
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  // pohon proses penuh: kill() saja menyisakan jendela dan proses anak di Windows
  if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
  else electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
