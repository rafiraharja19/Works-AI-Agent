/**
 * Fase 36.10c — Uji Electron nyata panel resource manager.
 * Bagian 1 (data nyata, tanpa screenshot): Stop pada terminal dan tab browser buatan tes ini, polling.
 * Bagian 2 (data tiruan lewat fetch yang diganti): sakelar, konfirmasi, Stop all, kosong, gagal, tema, lebar, screenshot.
 * Data di WORKS_DATA_DIR sementara; hanya proses milik Electron tes ini yang dihentikan.
 *
 * Penggunaan: node apps/desktop/test/36-10c-panel-interaksi.mjs [outDir]
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-36-10c-panel"));
mkdirSync(outDir, { recursive: true });
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dataDir = mkdtempSync(join(tmpdir(), "works-36-10c-"));
const site = createServer((req, res) => res.end("<title>Works test page</title><h1>Works test page</h1>"));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${site.address().port}/`;
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost", WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? "  ok " : "GAGAL"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(name);
};
const ev = async (expression) => {
  const { result, exceptionDetails } = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
async function waitFor(expr, label, timeout = 15_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      if (await ev(expr)) return true;
    } catch {
      // halaman sedang dimuat ulang
    }
    await sleep(150);
  }
  if (label) check(`menunggu ${label}`, false);
  return false;
}

const PANEL = `document.querySelector('[role="dialog"][aria-label="Resources"]')`;
const DIALOG = `document.querySelector('[role="alertdialog"]')`;
const q = (selector) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.getBoundingClientRect().width)`;
const button = (scope, text) => `[...(${scope}?.querySelectorAll("button") ?? [])].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;
const stopButton = (name) => q(`[aria-label="Stop ${name}"]`);
const panelText = () => ev(`${PANEL}?.textContent ?? ""`);

/** Klik mouse sungguhan di tengah elemen (kursor juga memunculkan Stop baris). */
async function click(expr, label) {
  const pos = await ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pos) return (check(`klik ${label}: elemen ada`, false), false);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...pos });
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(350);
  return true;
}
async function press(key, code, text) {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code, ...(text ? { text } : {}) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code });
  await sleep(350);
}
const enter = () => press("Enter", 13, "\r");
const escape = () => press("Escape", 27);
const trigger = q('button[aria-label^="Resources"]');
const openPanel = async () => {
  await click(trigger, "tombol Resources");
  return waitFor(`!!${PANEL}`, "panel terbuka", 5_000);
};
const size = (width, height = 800) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const shot = async (name) => {
  await sleep(300);
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
const onTop = (expr) => ev(`(() => { const el = ${expr}; const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()`);

async function reload(theme, layout) {
  await ev(`(() => {
    localStorage.setItem("works.setup.skipped", "1");
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.sidebarRail", "0");
    localStorage.setItem("works.activeTeamId.v1", "umum");
    localStorage.removeItem("works.resources.view");
    ${layout ? `localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(layout))});` : ""}
    window.__reloading = true;
    location.hash = "#/chat";
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await waitFor(`!window.__reloading && document.readyState === "complete" && !!document.querySelector("#app-sidebar nav")`, "aplikasi termuat", 30_000);
  await waitFor(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`, `tema ${theme}`, 5_000);
  await sleep(1200);
}

/** Fetch `/api/resources` diganti data tiruan bila `mock.scenario` diisi; permintaan lain diteruskan. */
const MOCK = `(() => {
  const real = window.fetch.bind(window);
  const MB = 1024 ** 2, GB = 1024 ** 3;
  const row = (id, group, name, cpu, mb, extra = {}) => ({ id, group, kind: "process", name, cpu, memory: mb * MB, processes: 1, team: null, chat: null, target: null, stoppable: true, confirm: false, unused: false, ...extra });
  const video = { id: "tv", name: "Video" };
  const LONG = "python render_every_scene_of_the_documentary_series --quality ultra --output final";
  let stopped = [];
  window.__mockPosts = [];
  const works = (scenario) => {
    const base = [
      row("w1", "works", "Window", 2, 286, { kind: "window", stoppable: false }),
      row("w2", "works", "Background service", 1, 342, { stoppable: false }),
    ];
    const busy = scenario === "empty" ? [] : [
      row("p1", "agents", "Claude Code", 4, 412, { team: video, chat: { id: "c1", title: "Narrator setup" }, confirm: true }),
      row("p2", "agents", "npm run dev", 2, 236, { team: video, chat: { id: "c1", title: "Narrator setup" }, confirm: true }),
      row("t1", "terms", "PowerShell", 0, 92, { kind: "terminal" }),
      row("b2", "browser", "youtube.com", 1, 204, { kind: "tab" }),
      row("l1", "models", "Ollama", 0, 1480, { stoppable: false }),
      row("x1", "agents", "npm run preview", 0, 141, { unused: true, chat: { id: "gone", title: "Old chat" } }),
      row("x2", "agents", "python worker", 0, 88, { unused: true }),
    ];
    if (scenario === "long") busy.push(row("long", "agents", LONG, 100, 99.9 * 1024, { team: video, chat: { id: "c1", title: "Narrator setup" } }));
    const rows = [...base, ...busy].filter((r) => !stopped.includes(r.id));
    const committed = scenario === "full" ? 9.9 : scenario === "high" ? 7.6 : 4.1;
    return { view: "works", desktop: true, total_memory: 11.7 * GB, memory: rows.reduce((s, r) => s + r.memory, 0), committed_memory: committed * GB, cpu: 10, rows };
  };
  const pc = () => {
    const app = (name, mb, processes, section = "apps", cpu = 0) => ({ id: name, name, section, processes, cpu, memory: mb * MB });
    return { view: "pc", desktop: true, total: 11.7 * GB, used: 7.9 * GB, available: 3.8 * GB, percent: 67.5, works: 2.4 * GB, other_apps: 2.4 * GB, windows: 3.1 * GB, cpu: 100,
      rows: [app("Works", 2460, 9, "works", 7), app("Google Chrome", 1180, 14, "apps", 3), app("Visual Studio Code", 640, 9, "apps", 1), app("Discord", 310, 6), app("Notepad", 24, 1), app("Printer helper", 18, 2), app("Service Host", 420, 40, "windows", 1), app("Other Windows memory", 2650, 0, "windows", null)] };
  };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  window.fetch = async (input, init) => {
    const target = new URL(typeof input === "string" ? input : input.url ?? String(input), location.href);
    const scenario = localStorage.getItem("mock.scenario");
    if (!scenario || !target.pathname.startsWith("/api/resources")) return real(input, init);
    if (target.pathname.endsWith("/stop-unused")) { window.__mockPosts.push("unused:" + JSON.parse(init.body).ids.join()); stopped.push("x1", "x2"); return json({ stopped: 2, failed: 0 }); }
    if (target.pathname.endsWith("/stop")) { const { id } = JSON.parse(init.body); window.__mockPosts.push(id); stopped.push(id); return json({ stopped: true }); }
    if (scenario === "fail") return json({ detail: "boom" }, 500);
    return json(target.searchParams.get("view") === "pc" ? pc() : works(scenario));
  };
})()`;

const scenario = (name) => ev(`localStorage.setItem("mock.scenario", ${JSON.stringify(name)})`);
const noOverflow = async (label) => check(`${label}: tanpa gulir mendatar`, !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth || (${PANEL} ? [...${PANEL}.querySelectorAll("*")].some((e) => getComputedStyle(e).overflowY === "auto" && e.scrollWidth > e.clientWidth) : false)`)));

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 240_000 });
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Network.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const reads = [];
  const pending = new Map();
  page.on(({ method, params }) => {
    if (method === "Network.requestWillBeSent" && params.request.method === "GET" && params.request.url.includes("/api/resources?")) {
      reads.push(Date.now());
      pending.set(params.requestId, Date.now());
    }
    if (method === "Network.loadingFinished" && pending.has(params.requestId)) console.log(`  info baca resource: ${Date.now() - pending.get(params.requestId)} ms`);
    if (method === "Runtime.exceptionThrown") consoleErrors.push(params?.exceptionDetails?.text ?? "exception");
  });
  await waitFor(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`, "backend", 60_000);
  await size(1280);

  console.log("bagian 1: data nyata");
  const tab = (id, kind, title, extra) => ({ id, kind, title, isPinned: false, color: null, status: "idle", ...extra });
  const term = tab("tab-term", "terminal", "Test terminal", { shellId: "pwsh", dormant: true });
  const web = tab("tab-web", "browser", "Works test page", { url });
  const group = (id, item) => ({ id, tabs: [item], activeTabId: item.id, recentTabIds: [item.id] });
  await reload("light", {
    version: 1,
    root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
    groups: { g0: group("g0", term), g1: group("g1", web) },
    activeGroupId: "g0",
    preset: "2x1",
    filledGroupId: null,
  });
  const wake = async (kind) => {
    const dormant = q(`[data-workspace-dormant="${kind}"] button`);
    if (await waitFor(`!!${dormant}`, null, 4_000)) await click(dormant, `bangunkan ${kind}`);
  };
  await wake("terminal");
  check("terminal tes berjalan", await waitFor(`document.querySelector("[data-terminal-pane]")?.getAttribute("data-terminal-status") === "running"`, null, 30_000));
  await wake("browser");
  await sleep(2500);

  reads.length = 0;
  await openPanel();
  // bacaan nyata pertama bisa lambat di mesin yang sibuk; lamanya dicetak di atas
  check("panel menampilkan terminal tes", await waitFor(`!!${stopButton("Test terminal")}`, null, 150_000), await panelText());
  check("panel menampilkan tab tes", await waitFor(`!!${stopButton("Works test page")}`, null, 150_000), await panelText());
  for (let i = 0; i < 300 && reads.length < 3; i++) await sleep(500);
  check("panel terbuka: polling berulang", reads.length >= 3, reads.length);
  await click(q('[role="dialog"][aria-label="Resources"] button[aria-label="Close"]'), "Close");
  await sleep(1500);
  reads.length = 0;
  await sleep(7000);
  check("panel tertutup: tidak ada polling 2 detik", reads.length === 0, reads.length);

  // Badan jawaban di renderer bisa tertunda puluhan detik di mesin yang sibuk (semua endpoint), jadi batasnya longgar.
  const SLOW = 150_000;
  const stopReal = async (name, gone) => {
    await openPanel();
    if (!(await waitFor(`!!${stopButton(name)}`, `baris ${name}`, SLOW))) return;
    await click(stopButton(name), `Stop ${name}`);
    await waitFor(`!!${DIALOG} || (${gone})`, null, SLOW);
    const asked = await ev(`!!${DIALOG}`);
    console.log(`  info Stop ${name}: konfirmasi ${asked ? "diminta" : "tidak diminta"}`);
    if (asked) {
      check(`${name}: dialog di atas panel`, await onTop(button(DIALOG, "Stop")));
      await click(button(DIALOG, "Stop"), "konfirmasi Stop");
    }
    check(`${name}: proses berhenti`, await waitFor(gone, null, SLOW));
    check(`${name}: baris hilang dari panel`, await waitFor(`!${stopButton(name)}`, null, SLOW));
    check(`${name}: panel tetap terbuka`, await ev(`!!${PANEL}`));
    await escape();
  };
  await stopReal("Test terminal", `document.querySelector("[data-terminal-pane]")?.getAttribute("data-terminal-status") !== "running"`);
  await stopReal("Works test page", `document.body.textContent.includes("This page stopped working")`);

  console.log("bagian 2: data tiruan");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: MOCK });
  const empty = { version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: group("g0", tab("tab-main", "chat", "New chat", {})) }, activeGroupId: "g0", preset: "1", filledGroupId: null };
  for (const theme of ["light", "dark"]) {
    await size(1280);
    await scenario("normal");
    await reload(theme, empty);
    const bg = await ev(`getComputedStyle(document.body).backgroundColor`);
    console.log(`  info latar ${theme}: ${bg}`);

    // keyboard: buka, sakelar, Stop, Escape
    await ev(`${trigger}.focus()`);
    await enter();
    check(`${theme}: panel terbuka lewat keyboard`, await waitFor(`!!${PANEL} && ${PANEL}.contains(document.activeElement)`, null, 5_000));
    await waitFor(`!!${stopButton("Claude Code")}`, "data tiruan");
    const header = async (label) => {
      const h = await ev(`(() => { const el = ${PANEL}.querySelector("h2"); return { text: el.textContent, cut: el.scrollWidth > el.clientWidth }; })()`);
      check(`${theme}: kepala panel ${label} utuh`, h.text.startsWith(`Resources${label}`) && !h.cut, h);
    };
    await header("Works");
    await shot(`works-1280-${theme}`);
    await noOverflow(`${theme} 1280 works`);
    await ev(`${PANEL}.querySelector('[role="switch"]').focus()`);
    await press(" ", 32, " ");
    check(`${theme}: sakelar lewat Spasi membuka This PC`, await waitFor(`${PANEL}.textContent.includes("Google Chrome")`, null, 8_000));
    await header("This PC");
    await shot(`pc-1280-${theme}`);
    await noOverflow(`${theme} 1280 pc`);
    check(`${theme}: This PC tanpa tombol Stop`, await ev(`!${PANEL}.querySelector('[aria-label^="Stop "]')`));
    await enter();
    check(`${theme}: sakelar lewat Enter kembali ke Works`, await waitFor(`!!${stopButton("Claude Code")}`, null, 8_000));

    await ev(`${stopButton("Claude Code")}.focus()`);
    check(`${theme}: Stop terlihat saat fokus`, await waitFor(`getComputedStyle(document.activeElement).opacity === "1"`, null, 3_000));
    await enter();
    check(`${theme}: konfirmasi Stop tampil`, await waitFor(`!!${DIALOG}`, null, 5_000));
    check(`${theme}: dialog di atas panel`, await onTop(button(DIALOG, "Cancel")));
    check(`${theme}: fokus bawaan Cancel`, await ev(`document.activeElement?.textContent.trim() === "Cancel"`), await ev(`document.activeElement?.textContent`));
    await shot(`konfirmasi-stop-${theme}`);
    await escape();
    check(`${theme}: Escape menutup dialog saja`, await ev(`!${DIALOG} && !!${PANEL}`));
    check(`${theme}: Cancel tidak menghentikan apa pun`, (await ev(`window.__mockPosts.length`)) === 0);

    await click(stopButton("PowerShell"), "Stop PowerShell (menganggur)");
    check(`${theme}: terminal menganggur berhenti tanpa konfirmasi`, await waitFor(`!${stopButton("PowerShell")} && !${DIALOG} && window.__mockPosts.includes("t1")`, null, 8_000));

    await click(button(PANEL, "Stop all"), "Stop all");
    await waitFor(`!!${DIALOG}`, "konfirmasi Stop all", 5_000);
    check(`${theme}: dialog Stop all di atas panel`, await onTop(button(DIALOG, "Stop all")));
    await shot(`konfirmasi-stop-all-${theme}`);
    await click(button(DIALOG, "Stop all"), "konfirmasi Stop all");
    check(`${theme}: Stop all mengirim id yang tampil di dialog`, await waitFor(`window.__mockPosts.some((p) => p.startsWith("unused:") && p.slice(7).split(",").sort().join() === "x1,x2")`, null, 8_000), await ev(`window.__mockPosts`));
    check(`${theme}: Not in use hilang`, await waitFor(`!${PANEL}.textContent.includes("Not in use")`, null, 8_000));
    await ev(`${PANEL}.querySelector('[aria-label="Close"]').focus()`);
    await escape();
    check(`${theme}: Escape menutup panel, fokus kembali ke tombol`, await ev(`!${PANEL} && document.activeElement?.getAttribute("aria-label")?.startsWith("Resources")`), await ev(`document.activeElement?.outerHTML.slice(0, 120)`));

    for (const [name, text] of [["high", "has reserved"], ["full", "almost full"], ["empty", "No agents or terminals are running"], ["fail", "Could not read running processes"]]) {
      await scenario(name);
      await reload(theme);
      if (name === "high" || name === "full") {
        check(`${theme} ${name}: titik memori pada tombol`, await waitFor(`/memory is/.test(${trigger}.getAttribute("aria-label"))`, null, 8_000));
      }
      await openPanel();
      check(`${theme} ${name}: pesan tampil`, await waitFor(`${PANEL}.textContent.includes(${JSON.stringify(text)})`, null, 8_000), await panelText());
      await shot(`${name}-${theme}`);
      if (name === "fail") {
        await sleep(4500);
        check(`${theme} fail: pesan tidak berkedip`, (await panelText()).includes(text));
        await scenario("normal");
        await click(button(PANEL, "Try again"), "Try again");
        check(`${theme} fail: Try again memulihkan`, await waitFor(`!!${stopButton("Claude Code")}`, null, 8_000));
      }
    }

    await scenario("long");
    await reload(theme);
    await openPanel();
    await waitFor(`${PANEL}.textContent.includes("99.9 GB")`, "nama panjang", 8_000);
    await ev(`[...${PANEL}.querySelectorAll('[aria-label^="Stop python render"]')][0].focus()`);
    const fit = await ev(`(() => {
      const panel = ${PANEL};
      const stop = panel.querySelector('[aria-label^="Stop python render"]');
      const row = stop.parentElement;
      const name = row.querySelector("[title]");
      const [lead, box, cpu, memory] = row.children;
      const s = stop.getBoundingClientRect();
      const hits = (el) => { const r = el.getBoundingClientRect(); return r.left < s.right && s.left < r.right; };
      const clipped = [...panel.querySelectorAll(".tabular-nums, [aria-label^='Sort by']")].filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth).map((el) => el.textContent);
      return { width: panel.getBoundingClientRect().width, ellipsis: name.scrollWidth > name.clientWidth, title: name.title === name.textContent, name: name.clientWidth, overName: hits(box), overMemory: hits(memory), clipped };
    })()`);
    console.log(`  info lebar ${theme}: ${JSON.stringify(fit)}`);
    check(`${theme}: panel 352 px`, fit.width === 352, fit.width);
    check(`${theme}: nama panjang dipotong dan punya title`, fit.ellipsis && fit.title, fit);
    check(`${theme}: Stop tidak menutupi nama atau memori`, !fit.overName && !fit.overMemory, fit);
    check(`${theme}: angka dan judul kolom tidak terpotong`, fit.clipped.length === 0, fit.clipped);
    await noOverflow(`${theme} nama panjang`);
    await shot(`nama-panjang-${theme}`);

    for (const height of [800, 600]) {
      await size(720, height);
      await scenario("normal");
      await reload(theme);
      await click(q('button[aria-label="Open navigation"]'), "Open navigation");
      await sleep(1000);
      await openPanel();
      await waitFor(`!!${stopButton("Claude Code")}`, "data tiruan 720");
      check(`${theme} 720x${height}: panel di dalam jendela`, await onTop(`${PANEL}`), await ev(`JSON.stringify(${PANEL}.getBoundingClientRect())`));
      await noOverflow(`${theme} 720x${height}`);
      await shot(`works-720x${height}-${theme}`);
      await click(stopButton("Claude Code"), "Stop di 720");
      check(`${theme} 720x${height}: dialog di atas panel`, (await waitFor(`!!${DIALOG}`, null, 5_000)) && (await onTop(button(DIALOG, "Cancel"))));
      await click(button(DIALOG, "Cancel"), "Cancel");
      check(`${theme} 720x${height}: panel tetap terbuka setelah Cancel`, await ev(`!!${PANEL}`));
    }
  }
  check("tanpa galat halaman", consoleErrors.length === 0, consoleErrors.slice(0, 5));
} catch (error) {
  check("skrip selesai", false, String(error?.stack ?? error));
} finally {
  page?.close?.();
  killProcessTree(electron);
  site.close();
  await sleep(1500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // Windows bisa masih memegang berkas database; folder sementara dibiarkan.
  }
  console.log(failures.length ? `GAGAL: ${failures.length}` : "LULUS", `— screenshot: ${outDir}`);
  process.exit(failures.length ? 1 : 0);
}
