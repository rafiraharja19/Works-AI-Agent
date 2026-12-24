/**
 * Fase 35.6 — Uji interaksi Electron nyata & screenshot untuk CreateTeamModal, CreateBotModal, dan BotFirstScreen.
 *
 * Penggunaan:
 *   node apps/desktop/test/35-6-create-team-bot-interaksi.mjs [outDir]
 * Default outDir: docs/design/screenshots/35-6-create-team-bot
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-6-create-team-bot"));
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
const dataDir = mkdtempSync(join(tmpdir(), "works-35-6-"));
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

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }); // jendela tertutup = "hidden": animasi keluar tidak jalan
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      const msg = (evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
      report.consoleErrors.push(msg);
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`window.__preReload = true; localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); location.hash = "#/chat";`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`), 30_000);
  await sleep(400);

  // 1. Open CreateTeamModal in light mode and capture screenshot
  await setTheme("light");
  check("click New team button", await clickSelector('[data-new-team]'));
  const teamModalOpen = Boolean(await waitFor(() => ev(`!!document.querySelector('[data-create-team-modal]')`), 5000));
  check("CreateTeamModal opens", teamModalOpen);

  await setInputValue('[data-create-team-modal] input[placeholder="Podcast studio"]', "Video creation");
  await setInputValue('[data-create-team-modal] textarea', "Educational YouTube scripts, cuts, and fact checks.");
  await clickSelector('[data-create-team-modal] [data-color-swatch="orange"]');
  await sleep(250);

  const teamModalBg = await ev(`getComputedStyle(document.documentElement).backgroundColor`);
  const teamModalOverflow = await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
  check("CreateTeamModal light no overflow", !teamModalOverflow, teamModalBg);
  await shot("create-team-light-1280");

  // 2. Submit CreateTeamModal -> new team + automatic Boss appear in sidebar
  check("submit Create team", await clickSelector('[data-create-team-modal] button[type="submit"]'));
  const teamCreated = Boolean(
    await waitFor(
      () =>
        ev(
          `!document.querySelector('[data-create-team-modal]') && Array.from(document.querySelectorAll('[data-team-item]')).some((el) => el.textContent?.includes("Video creation"))`,
        ),
      10_000,
    ),
  );
  check("new team appears in sidebar", teamCreated);

  const newTeamId = await ev(`(() => {
    const el = Array.from(document.querySelectorAll('[data-team-item]')).find((item) => item.textContent?.includes("Video creation"));
    return el?.getAttribute("data-team-item") ?? null;
  })()`);
  const bossCount = await ev(`document.querySelectorAll('[data-team-bots="${newTeamId}"] [data-bot-boss="true"]').length`);
  check("automatic Boss bot rendered in new team accordion", Boolean(newTeamId && bossCount === 1), { newTeamId, bossCount });

  // 3. Open CreateBotModal from new team accordion in dark mode and capture screenshot
  await setTheme("dark");
  check("click New bot inside team accordion", await clickSelector(`[data-team-new-bot="${newTeamId}"]`));
  const botModalOpen = Boolean(await waitFor(() => ev(`!!document.querySelector('[data-create-bot-modal]')`), 5000));
  check("CreateBotModal opens", botModalOpen);

  await setInputValue('[data-create-bot-modal] input[placeholder="Narrator"]', "Narrator");
  await setInputValue('[data-create-bot-modal] input[placeholder="Script writer"]', "Narrator");
  await setInputValue('[data-create-bot-modal] textarea', "Drafts engaging outlines, hooks, and episode scripts.");
  await clickSelector('[data-create-bot-modal] [data-color-swatch="violet"]');
  await sleep(250);

  const botModalOverflow = await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
  check("CreateBotModal dark no overflow", !botModalOverflow);
  await shot("create-bot-dark-1280");

  // 4. Submit CreateBotModal -> bot appears in accordion and opens BotFirstScreen
  check("submit Create bot", await clickSelector('[data-create-bot-modal] button[type="submit"]'));
  const firstScreenOpen = Boolean(
    await waitFor(
      () =>
        ev(
          `!document.querySelector('[data-create-bot-modal]') && !!document.querySelector('[data-bot-first-screen]') && document.querySelector('[data-bot-first-name]')?.textContent?.includes("Narrator")`,
        ),
      10_000,
    ),
  );
  check("BotFirstScreen opens for created bot", firstScreenOpen);

  const botInAccordion = await ev(`document.querySelector('[data-team-bots="${newTeamId}"]')?.textContent?.includes("Narrator") ?? false`);
  check("new bot appears in team accordion", botInAccordion);

  const firstScreenInfo = await ev(`(() => {
    const root = document.querySelector('[data-bot-first-screen]');
    const prompts = root?.querySelectorAll('[data-starter-prompt]').length ?? 0;
    const policy = root?.querySelector('[data-bot-policy-summary]')?.textContent ?? "";
    const hasComposer = !!root?.querySelector('[data-composer-input]');
    return { prompts, policy, hasComposer };
  })()`);
  check(
    "BotFirstScreen renders identity, policy, starters, composer",
    firstScreenInfo.prompts === 4 && firstScreenInfo.policy.includes("Video creation") && firstScreenInfo.hasComposer,
    firstScreenInfo,
  );

  // Move pointer away for clean screenshots
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1000, y: 700 });
  await sleep(250);

  // 5. Capture BotFirstScreen dark 1280 & light 1280
  await setTheme("dark");
  const dark1280Overflow = await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
  check("BotFirstScreen dark 1280 no overflow", !dark1280Overflow);
  await shot("bot-first-screen-dark-1280");

  await setTheme("light");
  const light1280Overflow = await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
  check("BotFirstScreen light 1280 no overflow", !light1280Overflow);
  await shot("bot-first-screen-light-1280");

  // 6. Verify starter prompt fills composer
  check("click starter prompt", await clickSelector('[data-bot-first-screen] [data-starter-prompt]'));
  const composerText = await ev(`(() => {
    const el = document.querySelector('[data-bot-first-screen] [data-composer-input]');
    return el?.textContent || el?.value || "";
  })()`);
  check("starter prompt fills composer", composerText.length > 10, composerText);

  // Clear composer for clean narrow screenshot
  await ev(`(() => {
    const el = document.querySelector('[data-bot-first-screen] [data-composer-input]');
    if (el) { el.blur(); }
  })()`);

  // 7. Capture BotFirstScreen light 720
  await page.send("Emulation.setDeviceMetricsOverride", { width: 720, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  const light720Overflow = await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
  const starterOverlap = await ev(`(() => {
    const cards = Array.from(document.querySelectorAll('[data-bot-first-screen] [data-starter-prompt]')).map((el) => el.getBoundingClientRect());
    for (let i = 0; i < cards.length; i += 1) {
      for (let j = i + 1; j < cards.length; j += 1) {
        const a = cards[i], b = cards[j];
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 1 && overlapY > 1) return true;
      }
    }
    return false;
  })()`);
  check("BotFirstScreen light 720 no overflow or overlap", !light720Overflow && !starterOverlap, { light720Overflow, starterOverlap });
  await shot("bot-first-screen-light-720");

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
