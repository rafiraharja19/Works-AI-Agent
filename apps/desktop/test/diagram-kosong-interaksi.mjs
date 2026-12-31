/**
 * Uji Electron nyata "diagram di chat tampil kosong": data SEMENTARA + model palsu lokal. Mengukur kotak ISI SVG terhadap bingkai
 * (bukan hanya "SVG ada") untuk LR kecil, TD tinggi, sequence, dan flowchart lebar; terang/gelap, 1280x800 dan 720x600, Plain/Bubble,
 * sesudah jawaban selesai ditulis, sesudah dibuka ulang, dan sesudah ukuran jendela berubah.
 *
 *   node apps/desktop/test/diagram-kosong-interaksi.mjs [before|after]     (butuh `npm run build -w @works/ui`)
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const tag = process.argv[2] ?? "after";
const THEMES = (process.env.THEMES ?? "light,dark").split(",");
const MOTION = (process.env.MOTION ?? "reduce,no-preference").split(",");
const outDir = join(repoRoot, "docs", "design", "screenshots", "diagram-kosong");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));

const DIAGRAMS = {
  lr: "flowchart LR\n  A[Ask] --> B[Answer]",
  td: "flowchart TD\n  A[Commit] --> B[Lint] --> C[Test] --> D[Build] --> E[Sign] --> F[Upload] --> G[Verify] --> H[Release]",
  seq: "sequenceDiagram\n  participant U as User\n  participant A as App\n  participant S as Server\n  U->>A: Sign in\n  A->>S: Check token\n  S-->>A: OK\n  A-->>U: Welcome",
  wide: "flowchart LR\n  A[Open request] --> B[Read the files] --> C[Plan the change] --> D[Write the tests] --> E[Change the code] --> F[Run the checks] --> G[Open a pull request] --> H[Wait for review]",
};
const answer = (key) => "Here is the flow.\n\n```mermaid\n" + DIAGRAMS[key] + "\n```\n\nThat is all.";

const fake = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    const body = raw ? JSON.parse(raw) : {};
    if (!req.url.endsWith("/chat/completions") || !body.stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ id: "x", model: "fake-1", data: [], choices: [{ index: 0, message: { role: "assistant", content: "Live test" }, finish_reason: "stop" }] }));
    }
    const last = JSON.stringify([...(body.messages ?? [])].reverse().find((m) => m.role === "user")?.content ?? "");
    const key = /DRAW (\w+)/.exec(last)?.[1];
    const text = DIAGRAMS[key] ? answer(key) : "Done.";
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const send = (delta, finish = null) => res.write("data: " + JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, delta, finish_reason: finish }] }) + "\n\n");
    send({ role: "assistant" });
    for (let i = 0; i < text.length; i += 12) {
      send({ content: text.slice(i, i + 12) });
      await sleep(120);
    }
    send({}, "stop");
    res.end("data: [DONE]\n\n");
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));

const dataDir = mkdtempSync(join(tmpdir(), "works-diagram-kosong-"));
const seedCode = `
import json, sys
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
import conversations, provider_router
from pathlib import Path
from store import chat_data, db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(${JSON.stringify(dataDir)}).resolve()
provider_router.upsert_provider("fake", "openai_compat", "Fake", ${JSON.stringify(`http://127.0.0.1:${fake.address().port}/v1`)}, None, True, None)
provider_router.upsert_model("fake-1", "fake", capabilities={"tools": True})
for role in ("agent_step", "light", "chat", "default", "fast", "smart"):
    provider_router.set_role_route(role, ["fake-1"])
out = {}
for key, text in json.loads(${JSON.stringify(JSON.stringify(Object.fromEntries(Object.keys(DIAGRAMS).map((k) => [k, answer(k)]))))}).items():
    conv = chat_data.create_conversation()
    conversations.set_conversation_title(conv["id"], "Diagram " + key)
    user = conversations.insert_message(conv["id"], "user", "Show " + key, parent_id=None)
    conversations.advance_active_leaf(conv["id"], None, user["id"])
    bot = conversations.insert_message(conv["id"], "assistant", text, model="fake-1", segments=[{"id": "s1", "type": "markdown", "text": text, "status": "complete", "warnings": []}], artifacts=[], response_protocol_version=2, parent_id=user["id"])
    conversations.advance_active_leaf(conv["id"], user["id"], bot["id"])
    out[key] = {"id": conv["id"], "anchor": bot["id"]}
for motion in ${JSON.stringify(MOTION)}:
    for key in ${JSON.stringify(Object.keys(DIAGRAMS))}:
        live = chat_data.create_conversation()
        conversations.set_conversation_title(live["id"], "Live " + key)
        out["live-" + motion + key] = {"id": live["id"]}
print(json.dumps(out))
`;
const childEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };
delete childEnv.ELECTRON_RUN_AS_NODE;
delete childEnv.WORKS_DB_PATH;
const seed = JSON.parse(execFileSync(python, ["-c", seedCode], { env: childEnv, encoding: "utf8" }).trim().split("\n").pop());

const port = await freePort();
const env = { ...childEnv, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
// Tanpa dua sakelar ini jendela yang tertutup jendela lain tidak menghasilkan frame (ResizeObserver dan aliran teks berhenti).
const electron = spawn(createRequire(import.meta.url)("electron"), ["--disable-backgrounding-occluded-windows", "--disable-features=CalculateNativeWinOcclusion", desktopDir], { env, stdio: "ignore" });

let page;
const report = [];
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  report.push({ name, ok: Boolean(ok), detail });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name} ${JSON.stringify(detail)}`);
  if (!ok) failures.push(name);
};
const ev = (expression) => page.evaluate(expression);
async function waitFor(fn, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const size = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(900);
};
const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${tag}-${name}.png`), Buffer.from(data, "base64"));
};
async function setup(theme, answers) {
  await ev(`(localStorage.setItem("works.setup.skipped", "1"), localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.appearance", ${JSON.stringify(JSON.stringify({ answers }))}), window.__reloading = true, location.hash = "#/chat")`);
  await page.send("Page.reload");
  await waitFor(() => ev("!window.__reloading && !!document.querySelector('[data-composer-input]')"));
}
const CARD = `document.querySelector('[data-chat-diagram]')`;
const DRAWN = `!!${CARD}?.querySelector('[data-diagram-canvas] svg :is(g.node, .actor)')`;
async function openChat(key) {
  await ev("location.hash = '#/chat'");
  await sleep(200);
  await ev(`location.hash = "#/chat?c=${seed[key].id}"`);
  await waitFor(() => ev(`!!document.querySelector('[id="msg-${seed[key].anchor}"]') && ${DRAWN}`));
  await sleep(700);
}
/** Ukur di layar: bingkai = area gulir kanvas; isi = gabungan kotak semua bentuk dan teks di dalam SVG. */
const MEASURE = `(() => {
  const card = ${CARD};
  const frame = card.querySelector('[data-diagram-canvas] > div');
  const svg = frame.querySelector(':scope svg[id^="mermaid"]');
  card.scrollIntoView({ block: 'center' });
  frame.scrollTop = 0; frame.scrollLeft = 0;
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), r: r.right, b: r.bottom, l: r.left, t: r.top }; };
  const shapes = [...svg.querySelectorAll('rect, path, line, polygon, circle, ellipse, text, foreignObject')].filter((el) => !el.closest('defs, marker')).map((el) => el.getBoundingClientRect()).filter((r) => r.width + r.height > 0);
  const content = { l: Math.min(...shapes.map((r) => r.left)), t: Math.min(...shapes.map((r) => r.top)), r: Math.max(...shapes.map((r) => r.right)), b: Math.max(...shapes.map((r) => r.bottom)) };
  const f = box(frame), s = box(svg), wrap = svg.parentElement;
  const paint = (selector) => { const el = svg.querySelector(selector); if (!el) return null; const c = getComputedStyle(el); return { fill: c.fill, stroke: c.stroke, color: c.color, opacity: c.opacity }; };
  const nodeBox = svg.querySelector('g.node rect, rect.actor')?.getBoundingClientRect();
  return {
    frame: [f.w, f.h], svg: [s.w, s.h], svgAt: [s.x - f.x, s.y - f.y], viewBox: svg.getAttribute('viewBox'),
    wrapStyle: wrap.getAttribute('style'), svgAttr: [svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('style'), svg.getAttribute('preserveAspectRatio')],
    transform: [getComputedStyle(svg).transform, svg.querySelector(':scope > g[transform]')?.getAttribute('transform') ?? null],
    scroll: [frame.scrollWidth, frame.scrollHeight, frame.clientWidth, frame.clientHeight],
    content: { at: [Math.round(content.l - f.l), Math.round(content.t - f.t)], size: [Math.round(content.r - content.l), Math.round(content.b - content.t)] },
    inside: content.l >= f.l - 1 && content.t >= f.t - 1 && content.r <= f.r + 1 && content.b <= f.b + 1,
    insideX: content.l >= f.l - 1 && content.r <= f.r + 1,
    offCentre: Math.round(Math.abs((content.l + content.r) / 2 - (f.l + f.r) / 2)),
    node: nodeBox ? [Math.round(nodeBox.width), Math.round(nodeBox.height)] : null,
    paint: { node: paint('g.node rect, rect.actor'), label: paint('.nodeLabel, text.actor, text'), edge: paint('path.flowchart-link, .messageLine0'), bg: getComputedStyle(document.body).backgroundColor },
  };
})()`;
/** Diagram lebar (skala tidak turun di bawah 0.6) boleh digulir mendatar; selain itu isi harus utuh di dalam bingkai. */
async function measure(name, key) {
  // Gulir ke kartu lalu beri waktu: thread pendek memakai `content-visibility: auto`, ResizeObserver menyusul sesudahnya.
  await ev(`${CARD}.scrollIntoView({ block: "center" })`);
  await sleep(400);
  const m = await ev(MEASURE);
  check(`${name} ${key}`, fits(m, key), m);
}
/** Isi mengisi SVG (viewBox benar) dan berada di dalam bingkai; TD tinggi dan flowchart lebar boleh digulir sesuai desain kartu. */
function fits(m, key) {
  const filled = m.content.size[0] >= m.svg[0] * 0.7 && m.content.size[1] >= m.svg[1] * 0.7;
  const startVisible = m.content.at[0] >= -1 && m.content.at[1] >= -1;
  if (m.inside) return filled && m.offCentre <= 8; // 8: setengah lebar penggulir tegak
  return filled && startVisible && (key === "wide" || (key === "td" && m.insideX));
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 60_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") consoleErrors.push(evt.params.args?.map((a) => a.value ?? a.description).join(" "));
    if (evt.method === "Runtime.exceptionThrown") consoleErrors.push(evt.params?.exceptionDetails?.text);
  });
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60_000);

  for (const motion of MOTION) {
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: motion }] });
    for (const theme of THEMES) {
      for (const answers of ["plain", "bubble"]) {
        await size(1280, 800);
        await setup(theme, answers);
        for (const key of Object.keys(DIAGRAMS)) {
          const where = `${motion === "reduce" ? "reduced " : ""}${theme} ${answers}`;
          await openChat(key);
          await measure(`[${where} 1280 opened]`, key);
          if (motion === "reduce" && answers === "bubble" && (theme === "light" || key === "lr")) await shot(`${key}-${theme}-1280`);
          await size(720, 600);
          await measure(`[${where} resized 720]`, key);
          if (motion === "reduce" && answers === "plain" && theme === "light" && key === "lr") await shot(`${key}-${theme}-720`);
          await openChat(key);
          await measure(`[${where} 720 reopened]`, key);
          await size(1280, 800);
          await measure(`[${where} resized back 1280]`, key);
        }
      }
    }

    // Jawaban yang baru selesai ditulis (aliran dari model palsu), satu chat per diagram.
    await size(1280, 800);
    await setup("light", "bubble");
    for (const key of Object.keys(DIAGRAMS)) {
      await ev(`location.hash = "#/chat?c=${seed["live-" + motion + key].id}"`);
      await sleep(900);
      await ev(`document.querySelector('[data-composer-input]').focus()`);
      await page.send("Input.insertText", { text: `DRAW ${key}` });
      await sleep(200);
      for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" ? { text: "\r" } : {}) });
      const ready = await waitFor(() => ev(`${DRAWN} && document.body.textContent.includes("That is all.")`), 60_000);
      await sleep(1500);
      const name = `[${motion === "reduce" ? "reduced " : ""}light bubble 1280 just written]`;
      if (ready) await measure(name, key);
      else check(`${name} ${key}`, false, "no diagram");
      if (ready && motion === "reduce" && key === "lr") await shot("lr-written");
    }
  }

  // Geser diagram lebar: kanvas menggulir (roda/penggulir); komponen tidak pernah punya seret tetikus.
  await size(1280, 800);
  await setup("light", "plain");
  await openChat("wide");
  await ev(`${CARD}.scrollIntoView({ block: "center" })`);
  await sleep(400);
  const canvas = `${CARD}.querySelector('[data-diagram-canvas] > div')`;
  const at = await ev(`(() => { const r = ${canvas}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const mouse = (type, extra) => page.send("Input.dispatchMouseEvent", { type, ...at, ...extra });
  await mouse("mousePressed", { button: "left", buttons: 1, clickCount: 1 });
  for (let step = 1; step <= 10; step++) await mouse("mouseMoved", { x: at.x - step * 30, button: "left", buttons: 1 });
  await mouse("mouseReleased", { x: at.x - 300, button: "left", clickCount: 1 });
  await sleep(300);
  const dragged = await ev(`${canvas}.scrollLeft`);
  await mouse("mouseWheel", { deltaX: 300, deltaY: 0 });
  await sleep(500);
  const wheeled = await ev(`${canvas}.scrollLeft`);
  check("pan: wheel scrolls a wide diagram, mouse drag does not (no drag-to-pan)", dragged === 0 && wheeled > 0, { dragged, wheeled });

  check("no console errors", consoleErrors.length === 0, consoleErrors);
} catch (error) {
  console.error(error);
  failures.push(String(error?.message ?? error));
} finally {
  writeFileSync(join(tmpdir(), `diagram-kosong-${tag}.json`), JSON.stringify({ report, failures }, null, 1));
  killProcessTree(electron);
  fake.close();
  await sleep(1500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* masih terkunci */
  }
}
console.log(failures.length ? `\nGAGAL ${failures.length}/${report.length}` : `\nSEMUA LULUS (${report.length} cek)`);
process.exit(failures.length ? 1 : 0);
