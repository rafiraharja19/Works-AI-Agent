/**
 * Slice 38.2t — Electron nyata: halaman "Team and bot size". Bawaan identik piksel dengan `main`; tiap titik awal dan
 * nilai ekstrem diukur terhadap nilai yang dipilih; halaman, papan ketik, Undo, dan bertahan setelah aplikasi dibuka ulang.
 *
 * Penggunaan (bangun `apps/ui/dist` branch dulu):
 *   node apps/desktop/test/38-2t-ukuran-team-bot-interaksi.mjs <dist-main> [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectBrowser, freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[3] ?? join(repoRoot, "docs", "design", "screenshots", "atur-ukuran-panel"));
mkdirSync(outDir, { recursive: true });
if (!process.argv[2]) throw new Error("Usage: <dist-main> [outDir]");
const DIST = { main: resolve(process.argv[2]), branch: join(repoRoot, "apps", "ui", "dist") };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-38-2t-"));
const pyEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };
const py = (body) =>
  execFileSync(python, ["-c", `import os, sys, time\nfrom pathlib import Path\nsys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})\nfrom store import db, bots\nassert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()\n${body}`], { env: pyEnv, encoding: "utf8" });
py("db.reset()");
cpSync(DIST.branch, join(dataDir, "ui"), { recursive: true });

let electron, page, port;
const report = { checks: {}, consoleErrors: [] };
const failures = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) {
    failures.push(name);
    console.log(`  FAIL ${name} — ${JSON.stringify(detail)}`);
  } else console.log(`  OK   ${name}`);
};

const ev = (expr) => page.evaluate(expr);
async function waitFor(fn, timeout = 25000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // retry
    }
    await sleep(150);
  }
  return null;
}

async function launch() {
  port = await freePort();
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(dataDir, "ui"), NO_PROXY: "127.0.0.1,localhost" };
  delete env.ELECTRON_RUN_AS_NODE;
  electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--disable-features=CalculateNativeWinOcclusion"], { env, stdio: "ignore" });
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await size(1280, 800);
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
}
const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const reload = async () => {
  await ev(`window.__preReload = true`);
  await page.send("Page.reload", { ignoreCache: true });
  await waitFor(() => ev(`!window.__preReload && !!document.querySelector('aside [data-team-list]')`), 30_000);
  await waitFor(() => ev(`!!document.querySelector('aside [data-bot-signal-dot], aside [data-team-signal-dot]')`), 8000);
  await sleep(1500);
};
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(500);
};
const shot = async (clip) => {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 400 });
  await ev(`document.activeElement?.blur()`);
  const { data } = await page.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  return Buffer.from(data, "base64");
};
const box = (selector) => ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x, y: r.y, width: Math.ceil(r.width), height: Math.ceil(r.height) }; })()`);
const save = (name, png) => writeFileSync(join(outDir, `${name}.png`), png);
const setLayout = async (sizeValue, width = 245) => {
  await ev(`(() => { ${sizeValue ? `localStorage.setItem("works.sidebarLayout", JSON.stringify({ version: 1, size: ${JSON.stringify(sizeValue)} }))` : `localStorage.removeItem("works.sidebarLayout")`}; localStorage.setItem("works.sidebarWidth", "${width}"); })()`);
  await reload();
};

/** Ukuran nyata di panel samping. */
const measure = () =>
  ev(`(() => {
    // Panel samping, atau pratinjau bila sedang di Settings (panel samping tidak digambar di sana).
    const list = [...document.querySelectorAll('[data-team-list="expanded"]')].find((e) => e.getBoundingClientRect().height > 0);
    const R = (e) => e.getBoundingClientRect(), S = (e) => getComputedStyle(e);
    const team = list.querySelector("[data-team-row]"), select = team.querySelector("[data-team-select]");
    const bots = [...list.querySelector("[data-team-bots]").querySelectorAll("[data-bot-row]")];
    const bot = bots[0], wrap = list.querySelector("[data-team-bots]");
    const name = (row) => row.querySelector("[data-row-name]"), sub = (row) => row.querySelector("[data-row-sub]");
    const avatar = (row) => R(row.querySelector("[data-bot-avatar]")).height;
    const rows = [...list.querySelectorAll("[data-team-row], [data-bot-row]")];
    const clipped = [];
    for (const row of rows) {
      const box = R(row);
      for (const el of row.querySelectorAll("*")) {
        const r = R(el);
        if (!r.width || !r.height || (el.closest("[data-bot-avatar]") && !el.matches("[data-bot-avatar]"))) continue;
        const badge = el.closest(".status-icon");
        // Lencana menggantung di sudut avatar (juga di bawaan): tidak boleh terpotong daftar atau menimpa avatar/nama baris lain.
        if (badge) {
          const hits = rows.filter((other) => other !== row).flatMap((other) => [...other.querySelectorAll("[data-bot-avatar], [data-row-name]")]).filter((o) => { const q = R(o); return r.left < q.right && r.right > q.left && r.top < q.bottom - 0.5 && r.bottom > q.top + 0.5; });
          const past = r.bottom - R(list).top + list.scrollTop - list.scrollHeight; // melewati ujung isi yang bisa digulir = terpotong
          if (hits.length || past > 0.5) clipped.push(["badge", hits.length, past]);
        } else if (r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5 || r.right > R(list).right + 0.5) clipped.push([el.tagName, el.getAttribute("class"), r.top - box.top, box.bottom - r.bottom]);
        if (el.matches('[data-bot-avatar="frame"]') && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) clipped.push(["initials", el.textContent, el.scrollWidth, el.clientWidth]);
        if (el.matches("[data-row-name], [data-row-sub]") && el.scrollHeight > el.clientHeight + 1) clipped.push(["text", el.textContent, el.scrollHeight, el.clientHeight]);
      }
    }
    const overlaps = rows.filter((row, i) => i && R(row).top < R(rows[i - 1]).bottom - 0.5).length;
    const position = (row) => { const s = sub(row); if (!s) return "none"; const a = R(name(row)), b = R(s); return b.top >= a.bottom - 1 ? "below" : Math.abs((a.top + a.bottom) - (b.top + b.bottom)) < 8 && b.left >= a.right - 1 ? "right" : "?"; };
    return {
      teamH: R(team).height, botH: R(bot).height, gap: bots[1] ? R(bots[1]).top - R(bot).bottom : null,
      teamA: avatar(team), botA: avatar(bot), teamText: R(select.querySelector(":scope > span.flex-col")).height, botText: R(bot.querySelector("[data-row-text]")).height,
      indent: parseFloat(S(wrap).marginLeft) + parseFloat(S(wrap).borderLeftWidth) + parseFloat(S(wrap).paddingLeft) - 7, tgap: [parseFloat(S(select).columnGap), parseFloat(S(bot).columnGap)],
      nameT: parseFloat(S(name(team)).fontSize), nameB: parseFloat(S(name(bot)).fontSize), subS: sub(bot) ? parseFloat(S(sub(bot)).fontSize) : null,
      line: /, 0\\)$|transparent|\\/ 0\\)$/.test(S(wrap).borderLeftColor) ? "no" : "yes", sub: position(bot), teamSub: position(team),
      clipped, overlaps, overflowX: list.scrollWidth - list.clientWidth, rows: rows.length,
      crowns: list.querySelectorAll("[data-bot-row] .text-status-warning-text").length, dots: list.querySelectorAll("[data-bot-signal-dot], [data-team-signal-dot]").length,
      playing: [...document.querySelectorAll("aside video")].filter((v) => !v.paused).length,
    };
  })()`);

const near = (a, b) => Math.abs(a - b) <= 1;
function verify(label, m, want) {
  const teamH = Math.max(want.teamH, m.teamA + 5, m.teamText + 2), botH = Math.max(want.botH, m.botA + 5, m.botText + 2);
  const bad = [];
  const eq = (key, got, expected) => (near(got, expected) ? null : bad.push({ key, got, expected }));
  eq("teamH", m.teamH, teamH), eq("botH", m.botH, botH), eq("gap", m.gap, want.gap), eq("teamA", m.teamA, want.teamA), eq("botA", m.botA, want.botA), eq("indent", m.indent, want.indent);
  eq("tgapTeam", m.tgap[0], want.tgap), eq("tgapBot", m.tgap[1], want.tgap), eq("nameT", m.nameT, want.nameT), eq("nameB", m.nameB, want.nameB);
  if (want.sub !== "none") eq("subS", m.subS, want.subS);
  if (m.line !== want.line) bad.push({ key: "line", got: m.line, expected: want.line });
  if (m.sub !== want.sub) bad.push({ key: "sub", got: m.sub, expected: want.sub });
  const teamSub = want.sub === "below" ? "below" : "none";
  if (m.teamSub !== teamSub) bad.push({ key: "teamSub", got: m.teamSub, expected: teamSub });
  check(`${label}: sizes match the chosen values`, bad.length === 0, bad.length ? bad : { teamH: m.teamH, botH: m.botH, teamA: m.teamA, botA: m.botA });
  check(`${label}: nothing clipped or overlapping`, m.clipped.length === 0 && m.overlaps === 0 && m.overflowX <= 0, { clipped: m.clipped.slice(0, 4), overlaps: m.overlaps, overflowX: m.overflowX });
  check(`${label}: crown and status badges stay, avatars still`, m.crowns > 0 && m.dots > 0 && m.playing === 0, { crowns: m.crowns, dots: m.dots, playing: m.playing });
}

const S = (teamH, botH, gap, teamA, botA, indent, tgap, nameT, nameB, subS, sub, line) => ({ teamH, botH, gap, teamA, botA, indent, tgap, nameT, nameB, subS, sub, line });
const CONFIGS = {
  large: S(45, 40, 2, 35, 35, 0, 8, 15, 14, 13, "below", "no"),
  compact: S(40, 34, 1, 28, 24, 12, 7, 13, 12, 11, "below", "yes"),
  "one-line": S(36, 28, 1, 26, 20, 10, 7, 13, 12, 11, "right", "yes"),
  "names-only": S(32, 24, 0, 22, 18, 8, 6, 13, 12, 11, "none", "yes"),
  "all-min": S(28, 24, 0, 18, 16, 0, 4, 11, 11, 10, "below", "yes"),
  "all-max": S(56, 52, 8, 44, 40, 32, 14, 16, 16, 14, "below", "yes"),
  "max-text-right": S(28, 24, 0, 18, 16, 20, 4, 16, 16, 14, "right", "yes"),
};

try {
  await launch();
  await ev(`localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); location.hash = "#/chat";`);
  await reload();
  const api = (method, path, body) => ev(`(async () => {
    const res = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${JSON.stringify(body ? JSON.stringify(body) : null)} });
    return { status: res.status, body: await res.json().catch(() => null) };
  })()`);
  const team = await api("POST", "/api/bot-teams", { slug: "studio", name: "Studio" });
  check("team with a boss created", team.status === 201, team.status);
  const teamId = team.body.team.id;
  const REFS = ["01-luna", "02-zest", "05-acorn", "07-gourd"];
  for (const [i, ref] of REFS.entries()) await api("POST", "/api/bots", { team_id: teamId, slug: `bot${i}`, name: `Bot ${ref.slice(3)}`, avatar_kind: "preset", avatar_ref: `bot-avatar-${ref}` });
  await api("POST", "/api/bots", { team_id: teamId, slug: "plain", name: "Initial Letters" });
  await api("PATCH", `/api/bot-teams/${teamId}`, { avatar_kind: "preset", avatar_ref: "bot-avatar-15-cactus" });
  py(`bid = {b["slug"]: b["id"] for b in bots.list_bots(team_id=${JSON.stringify(teamId)})}
now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
for slug in [k for k in bid if k != "bot1"]:
    c = db.insert("conversations", {"title": "Weekly report for the design review", "team_id": ${JSON.stringify(teamId)}, "bot_id": bid[slug], "unread": 1, "ai_status": "awaiting_input", "ai_status_at": now})
    m = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": "Seed."})
    db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))`);
  // Studio di atas dan terbuka, supaya baris Team pertama = Studio.
  await ev(`localStorage.setItem("works.sidebarOpenTeams", JSON.stringify({ [${JSON.stringify(teamId)}]: true })); localStorage.setItem("works.activeTeamId.v1", ${JSON.stringify(teamId)});`);
  await api("DELETE", "/api/bot-teams/umum");
  await reload();

  // 1. Bawaan: identik piksel dengan `main`.
  const aside = async () => ({ png: await shot(await box("aside")), boxes: await ev(`JSON.stringify([...document.querySelectorAll("aside [data-team-row], aside [data-bot-row], aside [data-bot-avatar], aside [data-team-new-bot]")].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, getComputedStyle(e).fontSize]; }))`), bg: await ev(`getComputedStyle(document.querySelector("aside")).backgroundColor`) });
  const pixelDiff = (a, b) => {
    writeFileSync(join(dataDir, "a.png"), a);
    writeFileSync(join(dataDir, "b.png"), b);
    return execFileSync(python, ["-I", "-c", "import sys\nfrom PIL import Image, ImageChops\na, b = (Image.open(p).convert('RGB') for p in sys.argv[1:3])\nprint(a.size if a.size != b.size else ImageChops.difference(a, b).getbbox())", join(dataDir, "a.png"), join(dataDir, "b.png")], { encoding: "utf8" }).trim();
  };
  const use = async (build) => {
    rmSync(join(dataDir, "ui"), { recursive: true, force: true });
    cpSync(DIST[build], join(dataDir, "ui"), { recursive: true });
    await reload();
  };
  const rail = async (on) => {
    await ev(`document.querySelector('[aria-label="${on ? "Collapse" : "Expand"} sidebar"]').click()`);
    await sleep(1000);
  };
  const themed = async () => {
    const out = {};
    for (const theme of ["light", "dark"]) {
      await setTheme(theme);
      out[theme] = await aside();
    }
    return out;
  };
  const identity = {};
  let railDefault;
  for (const build of ["main", "branch"]) {
    await use(build);
    for (const width of [190, 245, 360]) {
      await setLayout(null, width);
      identity[`${build}-${width}`] = await themed();
    }
    await setLayout(null, 245);
    await rail(true);
    identity[`${build}-rail`] = await themed();
    await rail(false);
  }
  for (const name of ["190", "245", "360", "rail"]) {
    for (const theme of ["light", "dark"]) {
      const a = identity[`main-${name}`][theme], b = identity[`branch-${name}`][theme];
      const diff = pixelDiff(a.png, b.png);
      check(`default ${name} ${theme}: pixels identical to main`, diff === "None" && a.boxes === b.boxes, { diff });
    }
  }
  check("theme really changes", identity["branch-245"].light.bg !== identity["branch-245"].dark.bg, [identity["branch-245"].light.bg, identity["branch-245"].dark.bg]);
  save("panel-bawaan-light", identity["branch-245"].light.png);
  railDefault = identity["branch-rail"];

  // 2. Tiap titik awal dan nilai ekstrem, tiga lebar, dua tema.
  for (const [label, want] of Object.entries(CONFIGS)) {
    for (const width of [190, 245, 360]) {
      await setLayout(want, width);
      for (const theme of ["light", "dark"]) {
        await setTheme(theme);
        verify(`${label} ${width} ${theme}`, await measure(), want);
        if (width === 245 && ["large", "compact", "one-line", "names-only", "all-min", "all-max"].includes(label)) save(`panel-${label}-${theme}`, await shot(await box("aside")));
      }
    }
  }
  // Rail tidak berubah: susunan sama persis; markup identik; beda warna <= 8/255 hanyalah antialias gambar avatar antar-render.
  const railHtml = () => ev(`document.querySelector("aside").innerHTML.replace(/radix-[^"]*|:r[^"]*/g, "")`);
  await setLayout(null, 245);
  await rail(true);
  const htmlDefault = await railHtml();
  await rail(false);
  await setLayout(CONFIGS.large, 245);
  await rail(true);
  check("rail markup unchanged under Large", (await railHtml()) === htmlDefault);
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    pixelDiff(railDefault[theme].png, await shot(await box("aside")));
    const max = Number(execFileSync(python, ["-I", "-c", "import sys\nfrom PIL import Image, ImageChops\na, b = (Image.open(p).convert('RGB') for p in sys.argv[1:3])\nprint(max(hi for lo, hi in ImageChops.difference(a, b).getextrema()) if a.size == b.size else 255)", join(dataDir, "a.png"), join(dataDir, "b.png")], { encoding: "utf8" }));
    check(`rail unchanged under Large ${theme}`, max <= 8, { maxChannelDiff: max });
  }
  await rail(false);

  // 3. Halaman: dibuka dari Sidebar dan Appearance, klik titik awal, papan ketik, Undo, Reset.
  await setLayout(null, 245);
  const click = (expr) => ev(`(() => { const e = ${expr}; if (!e) return false; e.click(); return true; })()`);
  const button = (text) => `[...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}))`;
  const rowButton = (label) => `[...document.querySelectorAll("button, [role=button]")].find((e) => e.textContent.includes(${JSON.stringify(label)}))`;
  const onPage = () => waitFor(() => ev(`!!document.querySelector('input[type="range"][aria-label="Team height"]')`), 10_000);
  const stored = () => ev(`JSON.parse(localStorage.getItem("works.sidebarLayout") ?? "{}").size ?? null`);
  const openers = [["sidebar", "Team and bot size", "pembuka-sidebar"], ["appearance", "Team and bot size in the sidebar", "pembuka-appearance"]];
  for (const [section, label, file] of openers) {
    for (const theme of ["light", "dark"]) {
      await ev(`location.hash = "#/settings?section=${section}"`);
      await setTheme(theme);
      await waitFor(() => ev(`!!(${rowButton(label)})`), 10_000);
      await ev(`(${rowButton(label)}).scrollIntoView({ block: "center" })`);
      await sleep(400);
      save(`${file}-${theme}`, await shot());
    }
    check(`opens from ${section}`, (await click(rowButton(label))) && (await onPage()), await ev(`location.hash`));
  }

  // Halaman penuh.
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    for (const [width, height, name] of [[1280, 800, "1280"], [1280, 1900, "1280-penuh"], [720, 800, "720"], [720, 600, "720x600"]]) {
      await size(width, height);
      await sleep(700);
      const overflow = await ev(`[document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("main, main *")].filter((e) => getComputedStyle(e).overflowY === "auto").map((e) => e.scrollWidth - e.clientWidth)]`);
      check(`page ${name} ${theme}: no horizontal scroll`, overflow.every((v) => v <= 0), overflow);
      if (name !== "720x600") save(`halaman-${name}-${theme}`, await shot());
    }
  }
  await size(1280, 800);
  await sleep(500);

  check("Large preset applies", (await click(button("Large"))) && (await waitFor(async () => (await stored())?.teamA === 35)), await stored());
  await sleep(600);
  verify("Large clicked on the page", await measure(), CONFIGS.large);
  check("Undo restores the default", (await click(button("Undo"))) && (await waitFor(async () => (await stored()) === null)), await stored());

  // Papan ketik: fokus penggeser, End / ArrowLeft / Home.
  const key = async (name, code) => {
    for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: code });
    await sleep(150);
  };
  const toasts = () => ev(`document.querySelectorAll("[data-sonner-toast]").length`);
  await waitFor(async () => (await toasts()) === 0, 15_000);
  await ev(`document.querySelector('input[aria-label="Team photo"]').focus()`);
  await key("End", 35);
  await key("ArrowLeft", 37);
  const slider = await ev(`(() => { const e = document.querySelector('input[aria-label="Team photo"]'); return { value: e.value, text: e.getAttribute("aria-valuetext") }; })()`);
  check("keyboard moves a slider and reads px", slider.value === "43" && slider.text === "43 px" && (await stored())?.teamA === 43, slider);
  check("moving a slider raises no notice", (await toasts()) === 0, await toasts());
  check("aside follows the slider live", near((await measure()).teamA, 43), (await measure()).teamA);
  check("Reset returns to default", (await click(button("Reset"))) && (await waitFor(async () => (await stored()) === null)), await stored());
  check("Undo restores the custom size", (await click(button("Undo"))) && (await waitFor(async () => (await stored())?.teamA === 43)), await stored());

  // 38.2y: pembatas di batas terbawah dengan baris terbesar tetap memperlihatkan satu Team dan satu Bot utuh.
  await ev(`location.hash = "#/chat"; localStorage.setItem("works.sidebarLayout", ${JSON.stringify(JSON.stringify({ version: 1, size: CONFIGS["all-max"] }))});`);
  await reload();
  await ev(`document.querySelector("[data-sidebar-split]").focus()`);
  await key("Home", 36);
  await sleep(500);
  const floor = await ev(`(() => {
    // General (tertutup) ada di atas Studio: gulir daftar sampai Studio paling atas, lalu satu Team + satu Bot harus utuh.
    const studio = [...document.querySelectorAll("aside [data-team-row]")].find((e) => e.textContent.includes("Studio"));
    studio.scrollIntoView({ block: "start" });
    const section = document.querySelector('aside [data-sidebar-section="teams"]').getBoundingClientRect();
    const team = studio.getBoundingClientRect(), bot = document.querySelector("aside [data-bot-row]").getBoundingClientRect();
    return { section: section.height, teamAbove: section.top - team.top, botBelow: bot.bottom - section.bottom, share: JSON.parse(localStorage.getItem("works.sidebarLayout")).teamsShare };
  })()`);
  check("largest rows at the splitter floor still show one whole Bot", floor.share > 0 && floor.teamAbove <= 0 && floor.botBelow <= 1, floor);
  save("panel-batas-teams-dark", await shot(await box("aside")));

  // Cari di Settings.
  await ev(`location.hash = "#/settings?section=general"`);
  await sleep(500);
  const typed = await ev(`(() => { const i = document.querySelector('input[type="search"], input[placeholder*="Search"]'); if (!i) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "team and bot size"); i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  const found = typed && (await waitFor(() => ev(`[...document.querySelectorAll("button, a, [role=option]")].some((e) => e.textContent.includes("Team and bot size"))`), 8000));
  check("Settings search finds it", found, { typed });

  // 4. Bertahan setelah aplikasi ditutup dan dibuka lagi.
  await ev(`location.hash = "#/settings?section=sidebar&page=size"`);
  await onPage();
  await click(button("Large"));
  await waitFor(async () => (await stored())?.teamA === 35);
  await ev(`location.hash = "#/chat"`);
  const browser = await connectBrowser(port);
  const exited = new Promise((done) => electron.once("exit", done));
  await browser.send("Browser.close").catch(() => {});
  const closed = await Promise.race([exited.then(() => true), sleep(20_000).then(() => false)]);
  if (!closed) killProcessTree(electron);
  check("app closed", closed, closed);
  await sleep(1500);
  await launch();
  await waitFor(() => ev(`!!document.querySelector('aside [data-bot-row]')`), 30_000);
  await sleep(1500);
  const after = await measure();
  check("Large survives a restart", near(after.teamA, 35) && near(after.botA, 35) && after.nameT === 15, { teamA: after.teamA, botA: after.botA, nameT: after.nameT });
  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
} catch (error) {
  console.error(error);
  check("script ran without exception", false, String(error));
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  await sleep(1000);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  console.log(`\nTotal checks: ${Object.keys(report.checks).length}, failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
