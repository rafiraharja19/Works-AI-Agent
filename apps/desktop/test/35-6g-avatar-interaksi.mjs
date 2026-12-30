/**
 * Fase 35.6g — Electron nyata: avatar tanpa bingkai (templat, unggah transparan, foto biasa, inisial), pemilih, tab, terang/gelap.
 *
 * Penggunaan:
 *   node apps/desktop/test/35-6g-avatar-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-6g-avatar"));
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
const dataDir = mkdtempSync(join(tmpdir(), "works-35-6g-"));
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

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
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
  const png = async (name, draw) => {
    const data = await ev(`(() => {
      const c = document.createElement("canvas"); c.width = c.height = 600;
      const x = c.getContext("2d"); ${draw}
      return c.toDataURL("image/png").split(",")[1];
    })()`);
    writeFileSync(join(dataDir, name), Buffer.from(data, "base64"));
    return join(dataDir, name);
  };
  const star = await png("star.png", `x.fillStyle="#e8735a"; x.beginPath(); x.moveTo(300,20); x.lineTo(580,540); x.lineTo(20,540); x.fill();`);
  const photo = await png("photo.png", `const g=x.createLinearGradient(0,0,600,600); g.addColorStop(0,"#2b6cb0"); g.addColorStop(1,"#f6ad55"); x.fillStyle=g; x.fillRect(0,0,600,600);`);

  const addBot = async (slug, name, extra = {}) => {
    const res = await api("POST", "/api/bots", { team_id: "umum", slug, name, ...extra });
    check(`bot ${slug} created`, res.status === 201, res.status === 201 ? undefined : res.body);
  };
  await addBot("fox", "Fox", { avatar_kind: "preset", avatar_ref: "bot-avatar-17-fox" });
  await addBot("plainbot", "Initials Bot", { color_from: "#7c3aed", color_to: "#a78bfa" });
  const teamPatch = await api("PATCH", "/api/bot-teams/umum", { avatar_kind: "preset", avatar_ref: "bot-avatar-15-cactus" });
  check("team gets a template", teamPatch.status === 200, teamPatch.status === 200 ? undefined : teamPatch.body);
  await reload();

  // Unggah lewat pemilih supaya deteksi transparansi klien ikut teruji.
  for (const [name, path] of [["Triangle", star], ["Photo Bot", photo]]) {
    await clickSelector('[data-team-new-bot="umum"]');
    await see("[data-create-bot-modal]");
    await setInputValue('[data-create-bot-modal] input[placeholder="Narrator"]', name);
    await openPicker();
    await pickFile(path);
    check(`${name}: crop step`, await see("[data-avatar-picker] canvas"));
    if (name === "Triangle") await shot("crop-light-1280");
    await clickText("[data-avatar-picker]", "Save");
    const kind = name === "Triangle" ? "art" : "photo";
    check(`${name}: preview is ${kind}`, (await gone("[data-avatar-picker]")) && (await see(`${PREVIEW} [data-bot-avatar="${kind}"] img`)));
    await clickSelector('[data-create-bot-modal] button[type="submit"]');
    check(`${name}: bot created`, await gone("[data-create-bot-modal]"));
  }
  // Team kedua supaya baris Team tampil; percakapan disemai supaya lencana status ada di sudut avatar.
  const video = await api("POST", "/api/bot-teams", { slug: "video", name: "Video", avatar_kind: "preset", avatar_ref: "bot-avatar-12-moon" });
  check("second team created", video.status === 201, video.status === 201 ? undefined : video.body);
  execFileSync(python, ["-c", `
import sys, time
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db, bots
now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
ids = {b["slug"]: b["id"] for b in bots.list_bots(team_id="umum")}
for slug, status, unread in (("fox", "generating", 0), ("triangle", "awaiting_input", 1), ("photo-bot", "idle", 1)):
    if slug in ids:
        c = db.insert("conversations", {"title": "Seed " + slug, "team_id": "umum", "bot_id": ids[slug], "unread": unread, "ai_status": status, "ai_status_at": now})
        m = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": "Seed."})
        db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
`], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });
  await reload();

  const kinds = () => ev(`Array.from(document.querySelectorAll('[data-team-bots="umum"] [data-bot-row]')).map((row) => {
    const a = row.querySelector('[data-bot-avatar]');
    const img = a?.querySelector('img');
    return { text: row.textContent.trim().slice(0, 16), kind: a?.dataset.botAvatar, bg: a?.style.background ?? "", radius: img ? getComputedStyle(img).borderRadius : null };
  })`);
  const rows = await waitFor(async () => {
    const list = await kinds();
    return list.filter((r) => r.kind === "art" || r.kind === "photo").length >= 3 && list;
  });
  const row = (text) => rows?.find((r) => r.text.includes(text));
  check("template has no frame or clip", row("Fox")?.kind === "art" && !row("Fox").bg && row("Fox").radius === "0px", row("Fox"));
  check("transparent upload keeps its shape", row("Triangle")?.kind === "art" && row("Triangle").radius === "0px", row("Triangle"));
  check("plain photo is a circle without gradient", row("Photo Bot")?.kind === "photo" && !row("Photo Bot").bg && row("Photo Bot").radius !== "0px", row("Photo Bot"));
  check("initials keep the frame", row("Initials Bot")?.kind === "frame" && row("Initials Bot").bg.includes("gradient"), row("Initials Bot"));

  const both = async (name) => {
    for (const theme of ["light", "dark"]) {
      await setTheme(theme);
      for (const width of [1280, 720]) {
        await viewport(width, 800);
        check(`${name} ${theme} ${width} no overflow`, !(await overflow()));
        await ev(`document.querySelector('[data-team-row="umum"]')?.scrollIntoView({ block: "start" })`);
        await shot(`${name}-${theme}-${width}`);
      }
    }
    await viewport(1280, 800);
    await setTheme("light");
  };
  check("team row shows a bare template", await see('[data-team-row="umum"] [data-bot-avatar="art"]'));
  check("team row without avatar keeps initials", await (async () => {
    const plain = await api("POST", "/api/bot-teams", { slug: "plain", name: "Plain" });
    await reload();
    return plain.status === 201 && see(`[data-team-row="${plain.body.team.id}"] [data-bot-avatar="frame"]`);
  })());

  const badges = await ev(`document.querySelectorAll('[data-team-bots="umum"] [data-bot-signal-dot]').length`);
  check("status badges sit on bot avatars", badges >= 1, badges);
  // Daftar Team dan Bot + tab (buka tiap Bot supaya tabnya ada).
  for (const name of ["Fox", "Triangle"]) {
    await ev(`Array.from(document.querySelectorAll('[data-team-bots="umum"] [data-bot-row]')).find((el) => el.textContent.includes(${JSON.stringify(name)}))?.setAttribute("data-open-me", "")`);
    await clickSelector("[data-open-me]");
    await ev(`document.querySelector("[data-open-me]")?.removeAttribute("data-open-me")`);
    await sleep(800);
  }
  await both("list-and-tabs");
  // Rail 64px: avatar Team tampil di sana juga.
  await viewport(1280, 800);
  await clickSelector('[aria-label="Collapse sidebar"]');
  check("team rail shows a bare template", await see('[data-team-list="rail"] [data-bot-avatar="art"]'));
  await shot("rail-light-1280");
  await setTheme("dark");
  await shot("rail-dark-1280");
  await setTheme("light");
  await clickSelector('[aria-label="Expand sidebar"]');

  await clickSelector('[data-team-new-bot="umum"]');
  await see("[data-create-bot-modal]");
  await openPicker();
  check("40 templates", (await ev(`document.querySelectorAll('[data-avatar-template]').length`)) === 40);
  check("picker buttons stay visible at 720x600", await (async () => {
    await viewport(720, 600);
    const ok = await ev(`Array.from(document.querySelectorAll('[data-avatar-picker] button')).filter((b) => ["Upload photo", "Use initials", "Use photo"].includes(b.textContent.trim())).every((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })`);
    await shot("picker-light-720x600");
    await viewport(1280, 800);
    return ok;
  })());
  await both("picker");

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
