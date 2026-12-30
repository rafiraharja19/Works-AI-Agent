/**
 * Fase 35.6h — Electron nyata: 40 avatar bergerak, id lama, Reduce motion, pemilih, rail, terang/gelap, beban CPU/memori, rekaman.
 *
 * Penggunaan:
 *   node apps/desktop/test/35-6h-avatar-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-6h-avatar"));
mkdirSync(outDir, { recursive: true });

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
const dataDir = mkdtempSync(join(tmpdir(), "works-35-6h-"));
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
  WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"),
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

const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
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

const clickSelector = async (sel) => {
  const pos = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    el.scrollIntoView({ block: "nearest" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
  if (!pos || pos.w === 0 || pos.h === 0) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await sleep(250);
  return true;
};

const setInputValue = async (sel, value) => {
  const ok = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return false;
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);
  await sleep(150);
  return ok;
};

const setTheme = async (theme) => {
  await ev(`(() => {
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    document.documentElement.dataset.theme = ${JSON.stringify(theme)};
    if (window.works?.desktop?.setTheme) window.works.desktop.setTheme(${JSON.stringify(theme)});
    return document.documentElement.dataset.theme;
  })()`);
  await sleep(300);
};

const exists = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const see = async (sel, timeout = 8000) => Boolean(await waitFor(() => exists(sel), timeout));
const gone = async (sel) => Boolean(await waitFor(async () => !(await exists(sel)), 8000));
const overflow = () => ev(`(() => {
  const wide = (el) => el.scrollWidth > el.clientWidth + 1;
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
  return wide(document.documentElement) || dialogs.some(wide);
})()`);
const viewport = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
};
const pickFile = async (path) => {
  const { result } = await page.send("Runtime.evaluate", { expression: `document.querySelector('[data-avatar-picker] [data-file-pick-input]')` });
  await page.send("DOM.setFileInputFiles", { files: [path], objectId: result.objectId });
  await sleep(200);
};
const clickText = async (scope, text) => {
  await ev(`(() => {
    document.querySelectorAll('[data-test-target]').forEach((el) => el.removeAttribute('data-test-target'));
    Array.from(document.querySelectorAll(${JSON.stringify(scope)} + " button")).find((el) => el.textContent?.trim() === ${JSON.stringify(text)} && !el.disabled)?.setAttribute("data-test-target", "");
  })()`);
  return clickSelector("[data-test-target]");
};
const openPicker = async () => {
  await clickSelector("[data-choose-photo]");
  return see("[data-avatar-picker]");
};
const PREVIEW = "[data-create-bot-modal] [data-avatar-preview]";

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await viewport(1280, 800);
  await ev(`window.__preReload = true; localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); location.hash = "#/chat";`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`), 30_000);
  await sleep(400);
  await setTheme("light");


  const api = (method, path, body) => ev(`(async () => {
    const res = await fetch(window.works.apiBase + ${JSON.stringify(path)}, {
      method: ${JSON.stringify(method)},
      headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" },
      body: ${JSON.stringify(body ? JSON.stringify(body) : null)},
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  })()`);
  const reload = async () => {
    await ev(`window.__preReload = true`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`), 30_000);
    await sleep(800);
  };

  const OLD = ["25-panda", "06-clover", "08-sprout", "01-mochi", "02-blue", "07-jelly", "10-cat", "04-bunny", "17-fox", "15-cactus"];
  const NEW = ["00-truffle", "01-luna", "02-zest", "05-acorn", "07-gourd", "09-shell", "13-shroom", "30-ghost", "31-star", "32-moon", "34-toadstool", "38-prickle", "39-mug", "41-cupcake", "42-waddle"];
  const refs = [...OLD, ...NEW];
  let made = 0;
  for (const [i, ref] of refs.entries()) {
    const res = await api("POST", "/api/bots", { team_id: "umum", slug: `bot${i}`, name: `Bot ${ref.slice(3)}`, avatar_kind: "preset", avatar_ref: `bot-avatar-${ref}` });
    if (res.status === 201) made += 1;
    else console.log(res.body);
  }
  check("25 bots created (10 with old ids)", made === 25, made);
  await api("PATCH", "/api/bot-teams/umum", { avatar_kind: "preset", avatar_ref: "bot-avatar-15-cactus" });
  execFileSync(python, ["-c", `
import sys, time
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db, bots
now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
ids = {b["slug"]: b["id"] for b in bots.list_bots(team_id="umum")}
for slug, status, unread in (("bot0", "idle", 1), ("bot1", "awaiting_input", 1), ("bot2", "idle", 1)):
    c = db.insert("conversations", {"title": "Seed " + slug, "team_id": "umum", "bot_id": ids[slug], "unread": unread, "ai_status": status, "ai_status_at": now})
    m = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": "Seed."})
    db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
`], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });
  await reload();
  await viewport(1280, 1600);

  // Panel samping (35.6h): gambar diam; bergerak saat Working, ditunjuk, atau difokuskan.
  const rowSel = (name) => `[data-bot-row="${botIds[name]}"]`;
  const botIds = Object.fromEntries((await api("GET", "/api/bot-teams")).body.teams.find((t) => t.id === "umum").bots.map((b) => [b.name, b.id]));
  const seen = () => ev(`(() => {
    const all = [...document.querySelectorAll('[data-team-bots="umum"] [data-bot-row] [data-bot-avatar]')];
    const imgs = all.flatMap((a) => [...a.querySelectorAll("img")]);
    const anim = (i) => /-80-|-80\\./.test(i.src);
    const who = (a) => a.closest("[data-bot-row]").getAttribute("data-bot-row");
    const team = document.querySelector('[data-team-row="umum"], [data-team-rail-item="umum"]');
    return {
      rows: all.length,
      art: all.filter((a) => a.dataset.botAvatar === "art").length,
      mounted: imgs.filter(anim).length,
      moving: all.filter((a) => [...a.querySelectorAll("img:not(.hidden)")].some(anim)).map(who),
      broken: imgs.filter((i) => !i.classList.contains("hidden") && (!i.complete || !i.naturalWidth)).length,
      team: [...team.querySelectorAll("img:not(.hidden)")].some(anim),
    };
  })()`);
  const movingIs = async (...names) => {
    const want = JSON.stringify(names.map((n) => botIds[n]).sort());
    return Boolean(await waitFor(async () => { const s = await seen(); return JSON.stringify(s.moving.sort()) === want && s.mounted === names.length; }, 8000));
  };
  const center = (sel) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const point = async (sel) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...(sel ? await center(sel) : { x: 900, y: 500 }) });
  const boxes = () => ev(`JSON.stringify([...document.querySelectorAll('[data-team-bots="umum"] [data-bot-row], [data-team-bots="umum"] [data-bot-avatar]')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }))`);
  // Catat bila ada avatar tanpa satu pun gambar siap (kedip).
  const watchBlank = () => ev(`(() => {
    window.__blank = 0;
    const root = document.querySelector('[data-team-bots="umum"]');
    new MutationObserver(() => {
      for (const a of root.querySelectorAll('[data-bot-avatar="art"]')) {
        if (![...a.querySelectorAll("img:not(.hidden)")].length) window.__blank += 1;
      }
    }).observe(root, { subtree: true, childList: true, attributes: true });
  })()`);
  await point(null);
  await watchBlank();
  const rest = await seen();
  check("25 bot avatars rest on stills, old ids included, nothing animated mounted", rest.art === 25 && rest.mounted === 0 && !rest.team && rest.broken === 0, rest);
  await center(rowSel("Bot luna")); // gulir dulu, supaya yang dibandingkan hanya efek tunjuk
  const before = await boxes();
  await point(rowSel("Bot luna"));
  check("hovered row animates, others rest", await movingIs("Bot luna"), await seen());
  check("no layout shift", (await boxes()) === before);
  await point(null);
  check("rests again after the pointer leaves", await movingIs());
  const tabTo = async (name) => {
    await ev(`(() => { const rows = [...document.querySelectorAll('[data-team-bots="umum"] [data-bot-row]')]; rows[rows.findIndex((r) => r.getAttribute("data-bot-row") === ${JSON.stringify(botIds[name])}) - 1].focus(); })()`);
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  };
  await tabTo("Bot zest");
  check("keyboard focus animates the row", await movingIs("Bot zest"), await seen());
  await ev(`document.activeElement?.blur()`);
  check("rests again after blur", await movingIs());
  await point('[data-team-row="umum"]');
  check("hovered team row animates the team avatar only", Boolean(await waitFor(async () => (await seen()).team, 8000)) && (await seen()).moving.length === 0, await seen());
  await point(null);
  check("no blank avatar while switching", (await ev(`window.__blank`)) === 0, await ev(`window.__blank`));

  const appearance = (motion) => ev(`(() => {
    const k = "works.appearance";
    const v = JSON.parse(localStorage.getItem(k) || "{}");
    v.motion = ${JSON.stringify(motion)};
    localStorage.setItem(k, JSON.stringify(v));
    document.documentElement.toggleAttribute("data-motion", ${JSON.stringify(motion)} !== "system");
    if (${JSON.stringify(motion)} !== "system") document.documentElement.setAttribute("data-motion", ${JSON.stringify(motion)});
    window.dispatchEvent(new Event("works:appearance"));
  })()`);
  // Beban: jumlah detik CPU dan working set semua proses Electron milik skrip ini.
  const usage = () => JSON.parse(execFileSync("powershell", ["-NoProfile", "-Command", `
    $all = Get-CimInstance Win32_Process -Filter "Name='electron.exe'"
    $ids = @(${electron.pid}); do { $new = @($all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId); $ids += $new } while ($new.Count)
    $p = Get-Process -Id $ids -ErrorAction SilentlyContinue
    @{ cpu = ($p | Measure-Object CPU -Sum).Sum; mb = [math]::Round(($p | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB) } | ConvertTo-Json -Compress
  `], { encoding: "utf8" }));
  report.load = {};
  const measure = async (name) => {
    await sleep(4000);
    const a = usage();
    const t = Date.now();
    await sleep(20000);
    const b = usage();
    report.load[name] = { cpuPercentOfOneCore: Math.round(((b.cpu - a.cpu) / ((Date.now() - t) / 1000)) * 1000) / 10, privateMb: b.mb, hidden: await ev(`document.hidden`) };
    console.log("  load", name, JSON.stringify(report.load[name]));
  };
  const freeze = () => ev(`[...document.querySelectorAll('img')].filter((i) => /-(80|128)-/.test(i.src) && i.naturalWidth).map((i) => { const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext("2d").drawImage(i, 0, 0); i.src = c.toDataURL(); }).length`);
  const setWorking = async (on) => {
    execFileSync(python, ["-c", `
import sys, time
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.execute("UPDATE conversations SET ai_status = ?, ai_status_at = ? WHERE title = 'Seed bot0'", (${on ? '"generating"' : '"idle"'}, time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())))
`], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });
    await reload();
    await viewport(1280, 1600);
    await point(null);
  };
  for (const round of [1, 2]) {
    await setWorking(false);
    await movingIs();
    await measure(`r${round}-idle-25`);
    console.log("  other animations", await ev(`JSON.stringify(Object.entries(document.getAnimations().filter((a) => a.playState === "running").reduce((n, a) => { const k = (a.animationName || a.transitionProperty || "script") + " on " + (a.effect?.target?.closest("[data-bot-signal-dot],[data-team-signal-dot]") ? "status icon" : a.effect?.target?.getAttribute("class")?.slice(0, 80)); n[k] = (n[k] || 0) + 1; return n; }, {})))`));
    await setWorking(true);
    check(`round ${round}: only the Working bot animates`, await movingIs("Bot panda"), await seen());
    await measure(`r${round}-one-working`);
    console.log("  frozen", await freeze());
    await measure(`r${round}-one-working-frozen`);
  }
  await reload();
  await viewport(1280, 1600);
  await point(null);

  await point(rowSel("Bot luna"));
  check("Working and hovered rows animate together", await movingIs("Bot panda", "Bot luna"), await seen());
  await appearance("reduced");
  check("Works Reduce motion wins", await movingIs(), await seen());
  await appearance("system");
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  check("OS reduce motion wins", await movingIs(), await seen());
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  check("animation returns", await movingIs("Bot panda", "Bot luna"), await seen());

  // Rekaman side panel.
  const box = await ev(`(() => { const r = document.querySelector('[data-team-bots="umum"]').getBoundingClientRect(); return { x: 0, y: 0, width: Math.ceil(r.right) + 8, height: Math.min(Math.ceil(r.bottom) + 8, innerHeight) }; })()`);
  mkdirSync(join(dataDir, "rec"), { recursive: true });
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    for (let i = 0; i < 24; i += 1) {
      const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: { ...box, scale: 1 } });
      writeFileSync(join(dataDir, "rec", `${theme}-${String(i).padStart(2, "0")}.png`), Buffer.from(data, "base64"));
      if (i % 8 === 0) await point(rowSel(["Bot luna", "Bot zest", "Bot moon"][i / 8]));
      await sleep(60);
    }
    execFileSync(python, ["-I", "-c", `
import sys, glob
from PIL import Image
frames = [Image.open(f).convert("RGB") for f in sorted(glob.glob(sys.argv[1]))]
frames[0].save(sys.argv[2], save_all=True, append_images=frames[1:], duration=120, loop=0, quality=80)
`, join(dataDir, "rec", `${theme}-*.png`), join(outDir, `panel-${theme}.webp`)]);
  }
  await setTheme("light");

  const backgrounds = {};
  await viewport(1280, 800);
  await ev(`Array.from(document.querySelectorAll('[data-team-bots="umum"] [data-bot-row]')).find((el) => el.textContent.includes("panda"))?.setAttribute("data-open-me", "")`);
  await clickSelector("[data-open-me]");
  await sleep(800);
  const both = async (name, height = 800) => {
    for (const theme of ["light", "dark"]) {
      await setTheme(theme);
      backgrounds[theme] = await ev(`getComputedStyle(document.body).backgroundColor`);
      for (const width of [1280, 720]) {
        await viewport(width, height);
        check(`${name} ${theme} ${width} no overflow`, !(await overflow()));
        await shot(`${name}-${theme}-${width}`);
      }
    }
    await viewport(1280, 800);
    await setTheme("light");
  };
  await both("list-and-tabs");
  check("theme really changes", backgrounds.light !== backgrounds.dark, backgrounds);
  check("status badges sit on bot avatars", (await ev(`document.querySelectorAll('[data-team-bots="umum"] [data-bot-signal-dot]').length`)) >= 1);

  await clickSelector('[aria-label="Collapse sidebar"]');
  check("team rail shows a bare template", await see('[data-team-list="rail"] [data-bot-avatar="art"]'));
  await point(null);
  const railMoving = () => ev(`[...document.querySelectorAll('[data-team-list="rail"] img:not(.hidden)')].filter((i) => /-80-|-80\\./.test(i.src)).length`);
  check("rail: only the Working bot animates", Boolean(await waitFor(async () => (await railMoving()) === 1, 8000)), await railMoving());
  await point(`[data-team-list="rail"] ${rowSel("Bot luna")}`);
  check("rail: hovered bot animates too", Boolean(await waitFor(async () => (await railMoving()) === 2, 8000)), await railMoving());
  await point(null);
  await shot("rail-light-1280");
  await setTheme("dark");
  await shot("rail-dark-1280");
  await setTheme("light");
  await clickSelector('[aria-label="Expand sidebar"]');

  await clickSelector('[data-team-new-bot="umum"]');
  await see("[data-create-bot-modal]");
  await openPicker();
  check("40 templates", (await ev(`document.querySelectorAll('[data-avatar-template]').length`)) === 40);
  const scrollPicker = (top) => ev(`document.querySelector('[aria-label="Photo templates"]').scrollTop = ${top}`);
  const tiles = () => ev(`[...document.querySelectorAll('[data-avatar-template] img:not(.hidden)')].filter((i) => /-128-|-128\\./.test(i.src) && i.complete).length`);
  const playing = () => ev(`[...document.querySelectorAll('[data-avatar-template]')].filter((t) => t.querySelector('img:not(.hidden)') && /-128-|-128\\./.test(t.querySelector('img:not(.hidden)').src)).map((t) => t.dataset.avatarTemplate + (t.getAttribute('aria-pressed') === 'true' ? ' (selected)' : '') + (t === document.activeElement ? ' (focused)' : ''))`);
  console.log("playing on open", JSON.stringify(await playing()));
  await ev(`document.activeElement?.blur()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 });
  await sleep(1000);
  const resting = await playing();
  check("picker tiles rest until pointed at", resting.length <= 1 && resting.every((id) => id.includes("(selected)")), resting);
  const spot = await ev(`(() => { const r = document.querySelector('[data-avatar-template="bot-avatar-01-luna"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...spot });
  await sleep(1000);
  const pointed = await playing();
  check("hovered tile animates", pointed.some((id) => id.startsWith("bot-avatar-01-luna")) && pointed.length === resting.length + 1, pointed);
  await appearance("reduced");
  await sleep(300);
  check("picker stills under Reduce motion", (await tiles()) === 0);
  await measure("picker-40-still");
  await appearance("system");
  await page.send("Page.bringToFront");
  await measure("picker-40-hover-only");
  // same screen, same other animations: only the avatar images are frozen to one frame
  console.log("frozen", await ev(`[...document.querySelectorAll('img')].filter((i) => /-(80|128)-/.test(i.src) && i.naturalWidth).map((i) => { const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext("2d").drawImage(i, 0, 0); i.src = c.toDataURL(); }).length`));
  await measure("picker-40-frozen");
  await both("picker-top");
  await scrollPicker(100000);
  await both("picker-bottom");
  check("picker buttons stay visible at 720x600", await (async () => {
    await viewport(720, 600);
    const ok = await ev(`Array.from(document.querySelectorAll('[data-avatar-picker] button')).filter((b) => ["Upload photo", "Use initials", "Use photo"].includes(b.textContent.trim())).every((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })`);
    await shot("picker-light-720x600");
    await viewport(1280, 800);
    return ok;
  })());
  await appearance("reduced");
  await sleep(300);
  await shot("picker-reduce-motion-light-1280");
  await appearance("system");

  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
  await page.send("Emulation.clearDeviceMetricsOverride");
} catch (error) {
  console.error(error);
  check("script ran without exception", false, String(error));
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  console.log(`\nTotal checks: ${Object.keys(report.checks).length}, failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
