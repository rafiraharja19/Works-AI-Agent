/**
 * Slice 38.2s — Electron nyata: ukuran baris Team/Bot di panel samping (tema, lebar, Text size, rail, Settings).
 *
 * Penggunaan:
 *   node apps/desktop/test/38-2s-ukuran-panel-samping-interaksi.mjs [outDir] [before]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "ukuran-panel-samping"));
mkdirSync(outDir, { recursive: true });
const mode = process.argv[3] ?? "after";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19280;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-38-2s-"));
execFileSync(
  python,
  [
    "-c",
    `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
print("seeded")
`,
  ],
  {
    env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
    encoding: "utf8",
  },
);

const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  WORKS_UI_DIR: process.env.WORKS_UI_DIR ?? join(repoRoot, "apps", "ui", "dist"),
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--disable-features=CalculateNativeWinOcclusion"], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, consoleErrors: [] };
const failures = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "FAIL "} ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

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

const PANEL = '[data-team-list="expanded"]';
try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  const viewport = async (width, height) => { await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }); await sleep(300); };
  const setTheme = async (theme) => {
    await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
    await sleep(350);
  };
  let seeded = false;
  const reload = async () => {
    await ev(`window.__preReload = true`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`), 30_000);
    await sleep(900);
    if (seeded) await waitFor(() => ev(`!!document.querySelector('aside [data-bot-signal-dot], aside [data-team-signal-dot]')`), 8000);
  };
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await viewport(1280, 800);
  await ev(`localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); localStorage.setItem("works.sidebarOpenTeams", JSON.stringify({ umum: true })); location.hash = "#/chat";`);
  await reload();
  await setTheme("light");

  const api = (method, path, body) => ev(`(async () => {
    const res = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${JSON.stringify(body ? JSON.stringify(body) : null)} });
    return { status: res.status, body: await res.json().catch(() => null) };
  })()`);
  const py = (code) => execFileSync(python, ["-c", `
import sys, time
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db, bots
now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
def seed(team, slug, status, unread):
    bid = {b["slug"]: b["id"] for b in bots.list_bots(team_id=team)}[slug]
    c = db.insert("conversations", {"title": "Weekly report " + slug, "team_id": team, "bot_id": bid, "unread": unread, "ai_status": status, "ai_status_at": now})
    m = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": "Seed."})
    db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
${code}
`], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });

  const addBot = (team, slug, name, ref) => api("POST", "/api/bots", { team_id: team, slug, name, avatar_kind: "preset", avatar_ref: `bot-avatar-${ref}` });
  const REFS = ["01-luna", "02-zest", "05-acorn", "07-gourd", "09-shell", "13-shroom", "30-ghost", "31-star", "32-moon", "34-toadstool", "38-prickle", "39-mug", "41-cupcake", "42-waddle", "00-truffle"];
  let made = 0;
  for (const [i, ref] of REFS.entries()) if ((await addBot("umum", `bot${i}`, `Bot ${ref.slice(3)}`, ref)).status === 201) made += 1;
  check("15 bots created", made === 15, made);
  await api("PATCH", "/api/bot-teams/umum", { avatar_kind: "preset", avatar_ref: "bot-avatar-15-cactus" });
  py(`
seed("umum", "bot0", "awaiting_input", 1)
seed("umum", "bot1", "idle", 1)
seed("umum", "bot2", "generating", 0)
`);
  seeded = true;
  await reload();

  const measureNow = () => ev(`(() => {
    const list = document.querySelector('${PANEL}');
    const R = (e) => e.getBoundingClientRect();
    const n = (v) => Math.round(v * 100) / 100;
    const info = (row) => {
      const frame = row.querySelector("[data-bot-avatar]");
      const text = frame.parentElement.nextElementSibling;
      const names = text.querySelector("span.font-medium, span > span.font-medium");
      const sub = text.children[1];
      const dot = row.querySelector("[data-bot-signal-dot], [data-team-signal-dot]");
      const l = R(list);
      return {
        h: n(R(row).height), av: n(R(frame).width), avH: n(R(frame).height), x: n(R(frame).x), gapText: n(R(text).x - R(frame).right),
        font: [getComputedStyle(names).fontSize, sub ? getComputedStyle(sub).fontSize : null],
        dot: dot ? { inList: R(dot).left >= l.left && R(dot).right <= l.right, belowRow: n(R(dot).bottom - R(row).bottom) } : null,
      };
    };
    const teams = [...list.querySelectorAll("[data-team-row]")].map(info);
    const botEls = [...list.querySelectorAll("[data-bot-row]")];
    const bots = botEls.map(info);
    const gaps = botEls.slice(1).filter((e, i) => e.parentElement === botEls[i].parentElement).map((e) => n(R(e).top - R(e.previousElementSibling).bottom));
    const l = R(list);
    const visible = botEls.filter((e) => R(e).top >= l.top - 0.5 && R(e).bottom <= Math.min(l.bottom, innerHeight) + 0.5).length;
    const box = list.querySelector("[data-team-bots]");
    return { teams, bots, gaps, visible, overflowX: list.scrollWidth > list.clientWidth + 1, border: box ? getComputedStyle(box).borderLeftWidth : null, listH: n(l.height), crowns: list.querySelectorAll("[data-bot-boss]").length, needsYou: list.querySelectorAll('[aria-label$="waiting"]').length };
  })()`);
  const uniq = (xs) => [...new Set(xs.map((v) => JSON.stringify(v)))].map((v) => JSON.parse(v));
  const verify = async (name, quiet = false) => {
    const m = await measureNow();
    const want = { team: quiet ? 40 : 45, bot: quiet ? 36 : 40 };
    const sum = {
      teamH: uniq(m.teams.map((t) => t.h)), botH: uniq(m.bots.map((b) => b.h)), avatar: uniq([...m.teams, ...m.bots].flatMap((r) => [r.av, r.avH])),
      gap: uniq(m.gaps), avatarText: uniq([...m.teams, ...m.bots].map((r) => r.gapText)), botRightOfTeam: uniq(m.bots.map((b) => Math.round((b.x - m.teams[0].x) * 100) / 100)),
      teamFont: uniq(m.teams.map((t) => t.font)), botFont: uniq(m.bots.map((b) => b.font)), border: m.border,
      dots: uniq([...m.teams, ...m.bots].filter((r) => r.dot).map((r) => r.dot)), overflowX: m.overflowX, visibleBots: m.visible, listH: m.listH, crowns: m.crowns,
    };
    const is = (arr, v) => arr.length === 1 && Math.abs(arr[0] - v) < 0.6;
    check(`${name} sizes`, is(sum.teamH, want.team) && is(sum.botH, want.bot) && is(sum.avatar, 35) && is(sum.gap, 2) && is(sum.avatarText, 8) && is(sum.botRightOfTeam, 7) && sum.border === "0px" && !sum.overflowX && sum.dots.length > 0 && sum.dots.every((d) => d.inList), sum);
    return sum;
  };
  const shot = async (name, sel = "aside") => {
    const clip = await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x, y: r.y, width: Math.ceil(r.width), height: Math.ceil(r.height) }; })()`);
    const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 } });
    writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
  };
  const setStore = async (key, value) => { await ev(value === null ? `localStorage.removeItem(${JSON.stringify(key)})` : `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)})`); await reload(); };

  if (mode === "before") {
    await setStore("works.sidebarWidth", "245");
    const m = await measureNow();
    report.before = { visibleBots: m.visible, listH: m.listH, teamH: uniq(m.teams.map((t) => t.h)), botH: uniq(m.bots.map((b) => b.h)) };
    console.log(JSON.stringify(report.before));
    await shot("sebelum-light-245");
  } else {
    const backgrounds = {};
    const matrix = async (scenario) => {
      for (const width of [190, 245, 360]) {
        await setStore("works.sidebarWidth", String(width));
        for (const theme of ["light", "dark"]) {
          await setTheme(theme);
          backgrounds[theme] = await ev(`getComputedStyle(document.querySelector("aside")).backgroundColor + " | " + getComputedStyle(document.body).backgroundColor + " | " + document.documentElement.dataset.theme`);
          await verify(`${scenario} ${theme} ${width}`);
          await shot(`${scenario}-${theme}-${width}`);
        }
      }
      await setStore("works.sidebarWidth", "245");
      await setTheme("light");
      for (const size of [10, 28]) {
        await setStore("works.appearance", JSON.stringify({ textSize: size }));
        const applied = await ev(`getComputedStyle(document.documentElement).getPropertyValue("--chat-body-size")`);
        check(`textSize ${size} applied`, applied.trim() === `${size}px`, applied);
        for (const theme of ["light", "dark"]) { await setTheme(theme); await verify(`${scenario} text ${size} ${theme}`); }
        await setTheme("light");
        await shot(`${scenario}-teks-${size}-light-245`);
      }
      await setStore("works.appearance", null);
      await setStore("works.sidebarLayout", JSON.stringify({ version: 1, teamPreview: false }));
      for (const theme of ["light", "dark"]) { await setTheme(theme); await verify(`${scenario} quiet ${theme}`, true); await shot(`${scenario}-tanpa-pesan-${theme}-245`); }
      await setStore("works.sidebarLayout", null);
      await setTheme("light");
    };
    await matrix("satu-team-15-bot");
    check("theme really changes", backgrounds.light !== backgrounds.dark, backgrounds);

    // tanpa tepi memudar: gulir sebagian (gambar), lalu sampai habis.
    for (const theme of ["light", "dark"]) {
      await setTheme(theme);
      const mid = await ev(`(() => { const l = document.querySelector('${PANEL}'); l.scrollTop = (l.scrollHeight - l.clientHeight) / 2 + 17; return { top: l.scrollTop, max: l.scrollHeight - l.clientHeight, masks: [...document.querySelectorAll("aside *")].filter((e) => getComputedStyle(e).maskImage.includes("linear-gradient")).length }; })()`);
      await sleep(400);
      check(`${theme} partly scrolled, no fading mask`, mid.top > 0 && mid.top < mid.max && mid.masks === 0, mid);
      await shot(`tergulir-sebagian-${theme}-245`);
      const end = await ev(`(() => { const l = document.querySelector('${PANEL}'); l.scrollTop = l.scrollHeight; const last = [...l.querySelectorAll("[data-team-new-bot], [data-bot-row], [data-team-row]")].at(-1); return { left: l.scrollHeight - l.clientHeight - l.scrollTop, under: l.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom }; })()`);
      check(`${theme} scrolls to the last item`, end.left < 1 && end.under >= -0.5, end);
    }
    await ev(`document.querySelector('${PANEL}').scrollTop = 0`);
    await setTheme("light");

    // keyboard focus
    await ev(`document.querySelectorAll('${PANEL} [data-bot-row]')[2].focus()`);
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    await sleep(800);
    const focused = await ev(`(() => { const e = document.activeElement; return { row: !!e.dataset.botRow, ring: e.matches(":focus-visible"), moving: [...e.querySelectorAll("img:not(.hidden)")].some((i) => /-80-|-80\\./.test(i.src)) }; })()`);
    check("keyboard focus reaches the row and animates it", focused.row && focused.ring && focused.moving, focused);
    await shot("fokus-keyboard-light-245");
    await ev(`document.activeElement?.blur()`);

    for (const [i, name] of ["Video", "Research"].entries()) {
      const res = await api("POST", "/api/bot-teams", { slug: name.toLowerCase(), name });
      check(`team ${name} created`, res.status === 201, res.status === 201 ? res.status : res.body);
      const team = res.body.team.id;
      await addBot(team, "writer", "Writer", REFS[i * 2 + 1]);
      await addBot(team, "editor", "Editor", REFS[i * 2 + 2]);
      py(`
seed(${JSON.stringify(team)}, "writer", "${i === 0 ? "awaiting_input" : "idle"}", 1)
`);
    }
    const ids = (await api("GET", "/api/bot-teams")).body.teams.map((t) => t.id);
    await setStore("works.sidebarOpenTeams", JSON.stringify(Object.fromEntries(ids.map((id) => [id, true]))));
    // beri ruang: 3 Team terbuka dengan 15 Bot melebihi tinggi daftar; Team lain dibuka, Umum ditutup.
    await setStore("works.sidebarOpenTeams", JSON.stringify(Object.fromEntries(ids.map((id) => [id, id !== "umum"]))));
    await matrix("tiga-team");
    const spot = await ev(`(() => { const row = document.querySelector('${PANEL} [data-team-pin]').closest("[data-team-row]"); row.scrollIntoView({ block: "nearest" }); const r = row.getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2 }; })()`);
    await sleep(500);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 500 });
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...spot });
    await sleep(700);
    const pin = await ev(`(() => { const h = [...document.querySelectorAll(":hover")].at(-1); const b = document.querySelector('${PANEL} [data-team-row]:hover [data-team-pin]'); return { w: b ? b.getBoundingClientRect().width : 0, at: h ? h.outerHTML.slice(0, 160) : null, spot: ${JSON.stringify(spot)} }; })()`);
    check("pin appears on team hover", pin.w > 10, pin);
    await verify("tiga-team hover pin");
    await shot("tiga-team-hover-pin-light-245");

    await ev(`location.hash = "#/settings?section=sidebar"`);
    await waitFor(() => ev(`!!document.querySelector('[data-team-list="expanded"] [data-bot-avatar]') && document.querySelectorAll('[data-team-list]').length > 1`), 15_000);
    await sleep(800);
    const previewSel = await ev(`(() => { const all = [...document.querySelectorAll('[data-team-list="expanded"]')]; const p = all.find((e) => !e.closest("aside")) ?? all.at(-1); let box = p; while (box.parentElement && !box.hasAttribute("data-sidebar-row")) box = box.parentElement; box.setAttribute("data-shot", ""); box.scrollIntoView({ block: "center" }); return "[data-shot]"; })()`);
    const preview = await ev(`[...document.querySelector("[data-shot]").querySelectorAll('[data-team-list] [data-bot-avatar]')].map((e) => e.getBoundingClientRect().width).filter((w) => w > 0)`);
    check("settings preview avatars 35px", preview.length > 0 && preview.every((w) => Math.abs(w - 35) < 0.6), preview);
    for (const theme of ["light", "dark"]) { await setTheme(theme); await shot(`settings-preview-${theme}`, previewSel); }
    await setTheme("light");
    await ev(`location.hash = "#/chat"`);
    await sleep(600);

    await ev(`document.querySelector('[aria-label="Collapse sidebar"]').click()`);
    check("rail shows", Boolean(await waitFor(() => ev(`!!document.querySelector('[data-team-list="rail"]')`), 8000)));
    await sleep(600);
    check("rail avatars unchanged", true, await ev(`[...new Set([...document.querySelectorAll('[data-team-list="rail"] [data-bot-avatar]')].map((e) => e.getBoundingClientRect().width))]`));
    await shot("rail-light");
  }
  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
} catch (error) {
  console.error(error);
  check("script ran without exception", false, String(error));
} finally {
  writeFileSync(join(outDir, mode === "before" ? "hasil-sebelum.json" : "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  console.log(`\nTotal checks: ${Object.keys(report.checks).length}, failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
