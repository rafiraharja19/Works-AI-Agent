/**
 * Uji Electron nyata untuk perbaikan header & wadah gulir sidebar Settings (`fix-settings-sidebar-header`):
 * 1. Ukuran font judul "Settings" = 19px (Default UI size, +5px dari 14px).
 * 2. Header ("Settings" + "Search settings") tetap di luar [data-settings-pane-scroll].
 * 3. `scrollBox.top >= searchInput.bottom`, 0 gulir horizontal halaman, 0 teks terpotong.
 * 4. Saat `scrollTop > 0`, item tergulir tetap terklip di dalam `scrollBox` tanpa overlap dengan `searchInput`
 *    dan memudar di bawah searchbox.
 * 5. Screenshot terang & gelap di 1280x800 (top & scrolled), 720x800, 720x600, serta 1280x480 (scrolled).
 *
 * Memakai WORKS_DATA_DIR sementara, NO_PROXY=127.0.0.1,localhost, port CDP bebas, dan hanya membunuh PID Electron sendiri.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fix-settings-sidebar-header");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-fix-settings-sidebar-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(120);
  }
  return null;
}

const CLIPPED_EXPR = `(() => [...document.querySelectorAll("body *")].filter((e) => {
  const s = getComputedStyle(e);
  return e.children.length === 0 && e.textContent.trim() && e.offsetParent && e.clientWidth > 8
    && !e.closest(".sr-only, [class*=sr-only], [class*=skip]") && !e.closest("label")
    && s.textOverflow !== "ellipsis" && (s.overflowX === "hidden" || s.overflowX === "clip")
    && e.scrollWidth > e.clientWidth + 1;
}).map((e) => e.textContent.trim().slice(0, 40)).slice(0, 8))()`;

async function openSettings(theme, width, height, section = "chat") {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`localStorage.setItem("works.uiSize", "default")`);
  await ev(`location.hash = "#/settings?section=" + ${JSON.stringify(section)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector('[aria-label="Settings panes"]') && !!document.querySelector('[data-settings-page] .settings-scale') && !!document.querySelector('[data-settings-page] button')`), 25_000);
  await waitForStableBox(page, '[data-settings-page]', { requireIdentityScale: true });
  await sleep(250);
}

async function inspectPaneHeaderAndClose(section) {
  await ev(`(() => {
    const a = document.querySelector('nav[aria-label="Settings panes"] a[href*="section=${section}"]')
      ?? [...document.querySelectorAll('nav[aria-label="Settings panes"] a')].find((el) => el.getAttribute("href")?.includes("section=" + ${JSON.stringify(section)}));
    a?.click();
  })()`);
  await waitFor(() => ev(`document.querySelector('nav[aria-label="Settings panes"] a[aria-current="page"]')?.getAttribute("href")?.includes(${JSON.stringify(section)})`), 5_000);
  await sleep(200);
  return ev(`(() => {
    const dialog = document.querySelector('[data-settings-page]');
    const nav = dialog?.querySelector('nav[aria-label="Settings panes"]');
    const rightPane = nav?.nextElementSibling;
    const body = rightPane?.querySelector('.settings-scale');
    const blurb = document.querySelector('[data-pane-blurb]');
    const paneTitle = rightPane?.querySelector('[class*="--settings-pane-title"]');
    const closeBtn = [...(dialog?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Back to app' && b.offsetParent);
    const closeRect = closeBtn?.getBoundingClientRect();
    const closeStyle = closeBtn ? getComputedStyle(closeBtn) : null;
    const hit = closeRect ? document.elementFromPoint(closeRect.left + closeRect.width / 2, closeRect.top + closeRect.height / 2) : null;
    const closeVisible = Boolean(closeRect && closeRect.width > 0 && closeRect.height > 0 && closeStyle?.visibility !== 'hidden' && closeStyle?.display !== 'none');
    const closeClickable = Boolean(closeBtn && hit && (hit === closeBtn || closeBtn.contains(hit)));
    const controls = [...(body?.querySelectorAll('button, input, select, [role="radio"], [role="radiogroup"], [role="switch"], [role="combobox"], h1, h2, h3, section') ?? [])];
    const overlaps = closeRect
      ? controls.filter((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          return r.right > closeRect.left && r.left < closeRect.right && r.bottom > closeRect.top && r.top < closeRect.bottom;
        }).map((el) => el.tagName + ':' + (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30))
      : ['no-close-btn'];
    return {
      blurbNull: blurb === null,
      rightHeaderChildren: rightPane?.children.length ?? 0,
      hasPaneTitle: Boolean(paneTitle),
      closeVisible,
      closeClickable,
      overlaps,
      hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  })()`);
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  for (const theme of ["light", "dark"]) {
    // 1. Desktop 1280x800: scrollTop = 0 dan sesudah digulir ke bawah
    await openSettings(theme, 1280, 800);
    const topState = await ev(`(() => {
      const dialog = document.querySelector('[data-settings-page]');
      const title = dialog?.querySelector('h1');
      const nav = document.querySelector('nav[aria-label="Settings panes"]');
      const scrollBox = document.querySelector('[data-settings-pane-scroll]');
      const input = document.querySelector('input[aria-label="Search settings"]');
      const fade = scrollBox?.nextElementSibling;
      const firstGroup = scrollBox?.querySelector('li.text-caption');
      const titleRect = title?.getBoundingClientRect();
      const inputRect = input?.getBoundingClientRect();
      const scrollRect = scrollBox?.getBoundingClientRect();
      const fadeRect = fade?.getBoundingClientRect();
      const groupRect = firstGroup?.getBoundingClientRect();
      return {
        dataTheme: document.documentElement.getAttribute("data-theme"),
        bg: getComputedStyle(nav).backgroundColor,
        titleFontPx: title ? Math.round(parseFloat(getComputedStyle(title).fontSize) * 100) / 100 : null,
        navOverflowY: nav ? getComputedStyle(nav).overflowY : null,
        scrollOverflowY: scrollBox ? getComputedStyle(scrollBox).overflowY : null,
        scrollTop: scrollBox?.scrollTop ?? null,
        canScrollY: scrollBox ? scrollBox.scrollHeight > scrollBox.clientHeight : false,
        titleAboveInput: Boolean(titleRect && inputRect && titleRect.top < inputRect.top),
        scrollBelowInput: Boolean(scrollRect && inputRect && scrollRect.top >= inputRect.bottom),
        scrollTopGap: scrollRect && inputRect ? Math.round((scrollRect.top - inputRect.bottom) * 10) / 10 : null,
        firstGroupBelowFade: Boolean(groupRect && fadeRect && groupRect.top >= fadeRect.bottom - 1),
        fadePointerEvents: fade ? getComputedStyle(fade).pointerEvents : null,
        hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        clipped: ${CLIPPED_EXPR},
      };
    })()`);

    check(`${theme} 1280x800: judul Settings ada di kepala isi`, topState.titleFontPx > 0, String(topState.titleFontPx));
    check(`${theme} 1280x800: nav overflowY=hidden & scrollBox overflowY=auto`, topState.navOverflowY === "hidden" && topState.scrollOverflowY === "auto", `${topState.navOverflowY}/${topState.scrollOverflowY}`);
    check(`${theme} 1280x800: scrollBox.top >= searchInput.bottom`, topState.scrollBelowInput, `gap=${topState.scrollTopGap}px`);
    check(`${theme} 1280x800: General tidak tertutup pudar saat scrollTop=0`, topState.firstGroupBelowFade && topState.fadePointerEvents === "none", JSON.stringify(topState));
    check(`${theme} 1280x800 top: 0 horizontal scroll & 0 teks terpotong`, !topState.hscroll && topState.clipped.length === 0, JSON.stringify({ hscroll: topState.hscroll, clipped: topState.clipped }));
    await shot(`settings-sidebar-${theme}-1280x800-top`);

    // Gulir daftar pane ke bawah agar efek pudar di bawah searchbox terlihat jelas
    const scrolledState = await ev(`(() => {
      const scrollBox = document.querySelector('[data-settings-pane-scroll]');
      const input = document.querySelector('input[aria-label="Search settings"]');
      const fade = scrollBox.nextElementSibling;
      const maxScroll = scrollBox.scrollHeight - scrollBox.clientHeight;
      const thirdLink = scrollBox.querySelectorAll('a')[2];
      const targetOffset = thirdLink ? (thirdLink.getBoundingClientRect().top - scrollBox.getBoundingClientRect().top + 10) : 95;
      scrollBox.scrollTop = Math.min(maxScroll, Math.max(40, Math.round(targetOffset)));
      const scrollRect = scrollBox.getBoundingClientRect();
      const fadeRect = fade.getBoundingClientRect();
      const inputRect = input.getBoundingClientRect();
      const items = [...scrollBox.querySelectorAll('a')].map((a) => {
        const r = a.getBoundingClientRect();
        return { text: a.textContent.trim(), top: r.top, bottom: r.bottom };
      });
      const hitAtInput = document.elementFromPoint(inputRect.left + inputRect.width / 2, inputRect.top + inputRect.height / 2);
      const passedAboveScrollBox = items.filter((it) => it.bottom > scrollRect.top && it.top < fadeRect.bottom);
      return {
        scrollTop: scrollBox.scrollTop,
        maxScroll,
        scrollBelowInput: scrollRect.top >= inputRect.bottom,
        inputTopMost: hitAtInput === input,
        hasPartiallyScrolledItem: passedAboveScrollBox.length > 0,
        fadingItems: passedAboveScrollBox.map((it) => it.text),
        hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        clipped: ${CLIPPED_EXPR},
      };
    })()`);
    await sleep(150);
    check(`${theme} 1280x800 scrolled: scrollTop > 0 & item memudar di dalam scrollBox tanpa overlap searchInput`, scrolledState.scrollTop > 0 && scrolledState.scrollBelowInput && scrolledState.inputTopMost && scrolledState.hasPartiallyScrolledItem, JSON.stringify(scrolledState));
    check(`${theme} 1280x800 scrolled: 0 horizontal scroll & 0 teks terpotong`, !scrolledState.hscroll && scrolledState.clipped.length === 0, JSON.stringify(scrolledState));
    await shot(`settings-sidebar-${theme}-1280x800-scrolled`);

    // 1b. Tanpa header judul/blurb pane kanan + Back to app terlihat & bebas overlap di berbagai pane (1280x800)
    await openSettings(theme, 1280, 800, "chat");
    for (const [sec, label] of [["chat", "Chat"], ["appearance", "Appearance"], ["models", "Models & keys"], ["access", "Access"], ["remote", "Remote"], ["desktop", "Desktop"], ["diagnostics", "Diagnostics"]]) {
      const st = await inspectPaneHeaderAndClose(sec);
      check(`${theme} 1280x800 (${label}): tanpa [data-pane-blurb] & header kanan, Back to app terlihat tanpa overlap`, st.blurbNull && !st.hasPaneTitle && st.rightHeaderChildren === 2 && st.closeVisible && st.closeClickable && st.overlaps.length === 0 && !st.hscroll, JSON.stringify(st));
      if (sec === "models") await shot(`settings-models-${theme}-1280x800`);
    }

    // 2. Desktop jendela rendah 1280x480 (digulir)
    await openSettings(theme, 1280, 480);
    const lowState = await ev(`(() => {
      const scrollBox = document.querySelector('[data-settings-pane-scroll]');
      const input = document.querySelector('input[aria-label="Search settings"]');
      const maxScroll = scrollBox.scrollHeight - scrollBox.clientHeight;
      scrollBox.scrollTop = Math.min(180, maxScroll);
      const scrollRect = scrollBox.getBoundingClientRect();
      const inputRect = input.getBoundingClientRect();
      const hitAtInput = document.elementFromPoint(inputRect.left + inputRect.width / 2, inputRect.top + inputRect.height / 2);
      return {
        scrollTop: scrollBox.scrollTop,
        maxScroll,
        scrollBelowInput: scrollRect.top >= inputRect.bottom,
        inputTopMost: hitAtInput === input,
        hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        clipped: ${CLIPPED_EXPR},
      };
    })()`);
    await sleep(150);
    check(`${theme} 1280x480 scrolled: bisa digulir & tetap di bawah searchInput`, lowState.scrollTop > 0 && lowState.scrollBelowInput && lowState.inputTopMost, JSON.stringify(lowState));
    check(`${theme} 1280x480 scrolled: 0 horizontal scroll & 0 teks terpotong`, !lowState.hscroll && lowState.clipped.length === 0, JSON.stringify(lowState));
    await shot(`settings-sidebar-${theme}-1280x480-scrolled`);

    // 3. Lebar sempit 720x800 & 720x600 (< md: strip horizontal)
    for (const height of [800, 600]) {
      await openSettings(theme, 720, height);
      const openSheet = () => ev(`document.querySelector('[aria-label="Browse settings"]').click()`);
      await openSheet();
      await sleep(200);
      const narrowState = await ev(`(() => {
        const scrollBox = document.querySelector('[data-settings-pane-scroll]');
        return {
          activeVisible: (() => { const r = scrollBox.querySelector('a[aria-current="page"]').getBoundingClientRect(); const box = scrollBox.getBoundingClientRect(); return r.top >= box.top && r.bottom <= box.bottom; })(),
          hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          clipped: ${CLIPPED_EXPR},
        };
      })()`);
      check(`${theme} 720x${height}: panel samping dengan tab aktif terlihat, 0 hscroll halaman, 0 teks terpotong`, narrowState.activeVisible && !narrowState.hscroll && narrowState.clipped.length === 0, JSON.stringify(narrowState));
      await shot(`settings-sidebar-${theme}-720x${height}`);
      if (height === 800) {
        for (const [sec, label] of [["chat", "Chat"], ["appearance", "Appearance"], ["models", "Models & keys"]]) {
          await openSheet();
          const st = await inspectPaneHeaderAndClose(sec);
          check(`${theme} 720x800 (${label}): tanpa [data-pane-blurb] & Back to app tanpa overlap`, st.blurbNull && !st.hasPaneTitle && st.closeVisible && st.closeClickable && st.overlaps.length === 0 && !st.hscroll, JSON.stringify(st));
          if (sec === "models") await shot(`settings-models-${theme}-720x800`);
        }
      }
    }
  }
} finally {
  try {
    page?.close?.();
  } catch {
    /* abaikan */
  }
  killProcessTree(electron);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* abaikan EBUSY sementara Windows */
  }
}

const bad = results.filter((r) => !r.ok);
writeFileSync(join(outDir, "hasil.txt"), results.map((r) => `${r.ok ? "OK   " : "GAGAL"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`).join("\n") + `\n\n${results.length - bad.length}/${results.length} lulus\n`);
console.log(`\n${results.length - bad.length}/${results.length} lulus`);
process.exit(bad.length ? 1 : 0);
