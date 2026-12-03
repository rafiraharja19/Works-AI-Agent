/**
 * Uji kartu rahasia 26.5 (request_secret) di chat dan Inbox, Electron nyata lewat CDP, terang dan gelap, 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Pengisian nilai (palsu) lewat endpoint asli; jawaban kartu dicegat di klien supaya model tidak dipanggil.
 *
 *   node test/p26-5-kartu-rahasia-interaksi.mjs   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const FAKE = "fake-value-26-5-not-a-real-key";
const dataDir = mkdtempSync(join(tmpdir(), "works-p265-"));
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const seedCards = `
import sys, json
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
import tools_secret
from pending_tool_calls import save_pending_tool_call
def chat(title, text):
    conv = db.insert("conversations", {"title": title})
    user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": text})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
    return conv["id"], user["id"]
def pending(title, name, service, reason, replacing, url):
    conv, user = chat(title, "Search the web for this week's releases.")
    args = {"name": name, "service": service, "reason": reason}
    questions = tools_secret._question(name, service, reason, replacing, url)["questions"]
    approval = {"tool": "request_secret", "args": args, "tier": "read", "summary": service, "preview": reason, "call_id": "c1", "slot": 0, "results": [None], "image_parts": []}
    state = {"tool_name": "ask_user_question", "approval": approval, "contents": [{"role": "user", "parts": [{"text": "x"}]}, {"role": "model", "parts": [{"function_call": {"name": "request_secret", "args": args}}]}], "model": "gemini-3.1-flash-lite", "system_instruction": "uji", "ask_round": 0, "tree_parent_id": user, "tree_expected_leaf_id": user}
    return {"conv": conv, "id": save_pending_tool_call(conv, "ask_user_question", state, questions=questions)}
def history():
    conv, user = chat("P265 history", "Search the web for this week's releases.")
    def row(i, name, decision):
        return {"id": i, "kind": "other", "name": "request_secret", "summary": "Request secret", "input_summary": "{}", "duration_ms": 900, "target": "secret:" + name, "status": "ok", "approval": {"decision": decision, "answered_at": 1762300000000}, "result_preview": ""}
    activity = [row("a1", "tavily_api_key", "allow_once"), row("a2", "exa_api_key", "deny")]
    asst = db.insert("messages", {"conversation_id": conv, "role": "assistant", "content": "I saved the Tavily key and skipped Exa.", "parent_id": user, "tool_activity": activity})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv))
    return conv
db.execute("DELETE FROM pending_tool_calls")  # kartu seed lain (opsi sangat panjang) melebarkan Inbox; di luar 26.5
def extra(title, name):
    return pending(title, name, "Tavily", "Web search needs a Tavily key.", False, "https://app.tavily.com/home")
print(json.dumps({
    **{k + "_" + t: extra("P265 " + k + " " + t, k + "_" + t + "_api_key") for k in ("retry", "inbox") for t in ("light", "dark")},
    "history": history(),
    "replace": pending("P265 replace", "github_personal_access_token_for_release_automation_read", "GitHub", "The token is needed to read private release notes.", True, None),
    "save": pending("P265 save", "tavily_api_key", "Tavily", "Web search needs a Tavily key.", False, "https://app.tavily.com/home"),
}))
`;
const seed = JSON.parse(execFileSync(python, ["-I", "-c", seedCards], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, encoding: "utf8", stdio: "pipe" }).trim().split("\n").pop());

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P265_OUT ?? join(repoRoot, "docs", "design", "screenshots", "fase-26-5");
mkdirSync(outDir, { recursive: true });
let page;
async function waitFor(fn, timeout = 20_000) {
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
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const card = (id) => (id ? `document.querySelector('[data-inbox-item="question:${id}"] [data-secret-card]')` : `document.querySelector("[data-secret-card]")`);
const open = async (hash, ready) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await sleep(600);
  if (!(await waitFor(() => ev(`document.readyState === "complete" && !!(${ready})`), 30_000))) throw new Error(`tidak muncul: ${hash} ${ready}`);
  await sleep(700);
};
const reveal = async (expr) => {
  await ev(`(${expr}).scrollIntoView({ block: "center" })`);
  await sleep(250);
};
const click = async (expr) => {
  await reveal(expr);
  const [x, y] = await ev(`(() => { const r = (${expr}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  await sleep(350);
};
const button = (id, label) => `[...${card(id)}.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)})`;
const type = async (id, text) => {
  await ev(`${card(id)}.querySelector("input").focus()`);
  await page.send("Input.insertText", { text });
  await sleep(250);
};
const text = (id) => ev(`${card(id)}?.innerText.replace(/\\s+/g, " ") ?? ""`);
// answer: status palsu untuk jawaban kartu (model tidak dipanggil); fill: bila diisi, pengisian rahasia juga dipalsukan; gone: item hilang dari Inbox.
const hook = ({ answer = 500, fill = 0, gone = "" } = {}) =>
  ev(`(() => { const f = window.fetch; window.__sent = []; let answered = false; window.fetch = async (input, init) => { const url = String(input?.url ?? input); const body = typeof init?.body === "string" ? init.body : ""; if (body.includes('"selected"')) { window.__sent.push(body); answered = true; return new Response("{}", { status: ${answer} }); } if (${fill} && url.includes("/api/secrets/requests/")) return new Response("{}", { status: ${fill} }); const res = await f(input, init); if (answered && ${JSON.stringify(gone)} && /\\/api\\/inbox(\\?|$)/.test(url)) { const data = await res.json(); data.items = data.items.filter((i) => i.id !== ${JSON.stringify("question:" + gone)}); return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } }); } return res; }; })()`);
const noLeak = async (label) => {
  const found = await ev(`(() => { const v = ${JSON.stringify(FAKE)}; return [document.documentElement.outerHTML.includes(v), [...document.querySelectorAll("input,textarea")].some((e) => e.value.includes(v)), JSON.stringify({ ...localStorage, ...sessionStorage }).includes(v), (window.__sent ?? []).join("").includes(v)]; })()`);
  check(`${label}: nilai tidak tersisa di DOM, input, storage, atau jawaban kartu`, found.every((x) => !x), JSON.stringify(found));
};
const noOverflow = async (label, id) => {
  const o = await ev(`(() => { const c = ${card(id)}; const r = c.getBoundingClientRect(); return { page: document.documentElement.scrollWidth - window.innerWidth, card: c.scrollWidth - c.clientWidth, right: Math.round(r.right - window.innerWidth) }; })()`);
  check(`${label}: tanpa luapan mendatar`, o.page <= 0 && o.card <= 1 && o.right <= 0, JSON.stringify(o));
};

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const { save, replace } = seed;

  await open(`#/chat?c=${save.conv}`, card());
  const t = await text();
  check("menunggu: judul, layanan, tautan host, nama, tombol Save mati", /Works needs an API key/.test(t) && /Get a key at app\.tavily\.com/.test(t) && /secret:tavily_api_key/.test(t) && (await ev(`${button(null, "Save")}.disabled && ${card()}.querySelector("input").type === "password"`)), t);
  check("kartu rahasia menggantikan kartu pertanyaan; tautan keluar aman", await ev(`!document.querySelector("[data-question-card]") && ${card()}.querySelector("a").target === "_blank" && ${card()}.querySelector("a").rel.includes("noopener")`));
  await noOverflow("menunggu", null);
  await reveal(card());
  await shot(`chat-waiting-${tag}`);

  if (width === 1280) {
    await type(null, FAKE);
    await click(button(null, "Show"));
    check("Show: input jadi teks", await ev(`${card()}.querySelector("input").type === "text"`));
    await shot(`chat-show-${tag}`); // nilai palsu terlihat memang tujuan keadaan ini
    await click(button(null, "Hide"));
    await hook({ fill: 500 });
    await click(button(null, "Save"));
    await waitFor(() => ev(`!!${card()}.querySelector("[role=alert]")`));
    check("gagal simpan: pesan tetap, input kosong", /Couldn't save the secret\. Try again\./.test(await text()) && (await ev(`${card()}.querySelector("input").value === ""`)), await text());
    await noLeak("gagal simpan");
    await reveal(card());
    await shot(`chat-error-${tag}`);

    await open(`#/chat?c=${seed[`retry_${theme}`].conv}`, card());
    await hook({ answer: 500 });
    await type(null, FAKE);
    await click(button(null, "Save"));
    await waitFor(() => ev(`!!(${button(null, "Retry")})`));
    check("jawaban gagal: Retry tanpa meminta nilai lagi", await ev(`!!(${button(null, "Retry")}) && !${card()}.querySelector("input")`), await text());
    check("jawaban kartu hanya label opsi", /"selected":\["Save"\]/.test(await ev(`(window.__sent ?? []).join("")`)));
    await noLeak("jawaban gagal");
    await reveal(card());
    await shot(`chat-retry-${tag}`);
  }

  await open(`#/chat?c=${replace.conv}`, card());
  const r = await text();
  check("replace: peringatan dan tombol Replace bergaya danger, tanpa tautan", /already has a value\. Saving replaces it\./.test(r) && !/Get a key/.test(r) && (await ev(`${button(null, "Replace")}.className.includes("bg-destructive")`)), r);
  await type(null, FAKE);
  const edge = await ev(`(() => { const s = getComputedStyle(${button(null, "Replace")}); return { bg: s.backgroundColor, bd: s.borderTopColor }; })()`);
  check("tombol utama: tepi senada latar (bukan tepi biru bawaan primary)", edge.bg === edge.bd, JSON.stringify(edge));
  await noOverflow("replace (nama panjang)", null);
  await reveal(card());
  await shot(`chat-replace-${tag}`);

  await open(`#/chat?c=${seed.history}`, `document.querySelector("[data-approval-row]")`);
  const rows = await ev(`[...document.querySelectorAll("[data-approval-row]")].map((e) => e.innerText.replace(/\\s+/g, " ").trim())`);
  check("riwayat: 'Saved as secret:nama' dan 'Key not added.'", JSON.stringify(rows) === JSON.stringify(["Saved as secret:tavily_api_key", "Key not added."]), JSON.stringify(rows));
  await shot(`chat-answered-${tag}`);

  await open("#/inbox", card(save.id));
  check("Inbox: kartu rahasia di baris item, tanpa tombol opsi ganda", await ev(`!document.querySelector('[data-inbox-item="question:${save.id}"] [role=group][aria-label^="Decide"] button')?.textContent.match(/^(Save|Cancel)$/)`), await text(save.id));
  await noOverflow("Inbox", save.id);
  const wide = await ev(`[...document.querySelectorAll("body *")].filter((e) => e.scrollWidth - e.clientWidth > 1 && /(auto|scroll)/.test(getComputedStyle(e).overflowX)).map((e) => ({ el: String(e.className).slice(0, 80), over: e.scrollWidth - e.clientWidth }))`);
  check("Inbox: tidak ada wadah bergulir mendatar", wide.length === 0, JSON.stringify(wide));
  await reveal(card(save.id));
  await shot(`inbox-waiting-${tag}`);

  if (width === 1280) {
    for (const [name, item, label, expected] of [["saved", seed[`inbox_${theme}`], null, `Saved as secret:inbox_${theme}_api_key`], ["cancelled", replace, "Cancel", "Key not added."]]) {
      await open("#/inbox", card(item.id));
      await hook({ answer: 200, gone: item.id });
      if (label) await click(button(item.id, label));
      else {
        await type(item.id, FAKE);
        await click(button(item.id, "Save"));
      }
      const done = await waitFor(() => ev(`(() => { const e = document.querySelector('[data-inbox-item="question:${item.id}"]'); return e && !e.querySelector("[data-secret-card]") && e.innerText.includes(${JSON.stringify(expected)}); })()`));
      check(`Inbox ${name}: baris Done berbunyi '${expected}'`, !!done);
      await noLeak(`Inbox ${name}`);
      if (done) await reveal(`document.querySelector('[data-inbox-item="question:${item.id}"]')`);
      await shot(`inbox-${name}-${tag}`);
    }
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) for (const width of [720, 1280, 1920]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  page?.close();
  killProcessTree(electron);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
