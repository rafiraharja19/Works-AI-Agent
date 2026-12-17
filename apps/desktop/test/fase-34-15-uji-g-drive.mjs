/**
 * Fase 34.15 / uji live G (langkah 31-33), mengemudikan sesi dari fase-34-15-uji-g-session.mjs (argumen: folder sesi). Pakai UI nyata, dialog "Open" Windows asli
 * (fase-34-15-dialog-input.ps1), dan agen Gemini nyata untuk "tab agen". Nilai cookie tidak pernah dicetak.
 * Hasil: <folder sesi>/hasil-g.json + screenshot ke docs/design/screenshots/fase-34-15-uji-live/g/.
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..");
const sessionDir = process.argv[2];
const S = JSON.parse(readFileSync(join(sessionDir, "session.json"), "utf8"));
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-34-15-uji-live", "g");
mkdirSync(shotDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (id, name, ok, detail = "") => { results.push({ id, name, ok: Boolean(ok), detail }); console.log(`${ok ? "OK   " : "GAGAL"} [${id}] ${name}${detail ? ` — ${detail}` : ""}`); };
const waitFor = async (fn, timeout = 20_000) => { const end = Date.now() + timeout; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch { /* ulang */ } await sleep(250); } return null; };
const url = (host, path) => `http://${host}:${S.webPort}${path}`;
const hitsNow = () => JSON.parse(readFileSync(join(sessionDir, "hits.json"), "utf8"));

const page = await waitForPage(S.debugPort, { timeout: 30_000 });
await page.send("Page.enable");
const ev = (expr) => page.evaluate(expr);
const shot = async (name) => writeFileSync(join(shotDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const rectOf = (sel, text) => ev(`(() => { const els = [...document.querySelectorAll(${JSON.stringify(sel)})]; const e = ${text ? `els.find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))` : "els[0]"}; if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
const click = async (sel, text) => { const r = await rectOf(sel, text); if (!r) throw new Error(`tidak ada: ${sel} ${text ?? ""}`); for (const t of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type: t, x: r.x, y: r.y, button: "left", clickCount: 1 }); await sleep(250); };
const BTN = "button,[role=button],[role=tab],[role=menuitem]";
const section = (name) => ev(`(document.querySelector(${JSON.stringify(name)}) ?? document.body).innerText`);
const dialog = (path) => spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "fase-34-15-dialog-input.ps1"), "-ProcId", String(S.pid), "-Path", path], { stdio: ["ignore", "pipe", "pipe"] });
const dlgClose = () => execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "fase-34-15-dialog-input.ps1"), "-ProcId", String(S.pid), "-Action", "close"], { encoding: "utf8" });
const ownerTab = () => ev(`document.querySelector("[data-browser-host]")?.getAttribute("data-browser-host")`);
const tabState = async () => { const id = await ownerTab(); return id ? ev(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(id)} })`) : null; };
const stateOf = (id) => ev(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(id)} })`).catch(() => null);
const navTo = (id, target) => ev(`window.works.desktop.browser.navigate({ tabId: ${JSON.stringify(id)}, url: ${JSON.stringify(target)} })`);
const dump = (t) => t.replace(/\s+/g, " ").slice(0, 400);

try {
  dlgClose();
  await ev(`location.hash = "#/chat"`);
  await waitFor(() => ev(`!!document.querySelector('[aria-label="New tab"]')`));
  // ---- buka tab Works browser (halaman tab baru) ----
  await click("[aria-label='New tab']"); await sleep(500);
  await click("*", "Works browser").catch(async () => { await ev(`[...document.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent.trim() === "Works browser")`); throw new Error("menu Works browser tak ditemukan"); });
  await waitFor(() => ev(`!!document.querySelector("[data-bookmark-import]")`));
  await sleep(800);
  await shot("00-halaman-tab-baru");

  // bersihkan sisa sesi sebelumnya (bukan bagian uji)
  for (const sel of ["[data-bookmark-delete]", "[data-cookie-delete]"]) if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) { await click(sel); await sleep(800); }
  // ================= 31: bookmark HTML, sebagian folder =================
  if (await ev(`!!document.querySelector("[data-bookmark-preview]")`)) await click("[data-bookmark-preview] button", "Cancel");
  await click("[data-bookmark-import]");
  await shot("31a-sumber-impor");
  const d31 = dialog(join(S.fileDir, "bookmarks-uji.html"));
  await click("button", "Choose file");
  const prev = await waitFor(() => ev(`document.querySelector("[data-bookmark-preview]")?.innerText ?? null`), 25_000);
  check("31.1", "dialog Open Windows asli muncul dan diisi", !!prev, dump(String(prev ?? "tak ada pratinjau")));
  d31.kill();
  await sleep(500);
  await shot("31b-pratinjau-bookmark");
  const prevText = String(prev ?? "");
  check("31.2", "pratinjau memuat hanya nama folder + jumlah (tanpa judul/URL bookmark)", /Folder Kerja\s*2/.test(prevText) && /Folder Pribadi\s*1/.test(prevText) && /Folder Belanja\s*3/.test(prevText) && !/Kerja Satu|Pribadi Satu|Belanja Satu|works-g-site|http/.test(prevText), dump(prevText));
  // hilangkan centang Folder Belanja (default semua terpilih)
  const folders = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll("[data-bookmark-folder]")].map((e) => [e.getAttribute("data-bookmark-folder"), e.innerText.split("\\n")[0]]))`));
  const belanja = folders.find((f) => f[1].includes("Belanja"));
  check("31.3", "semua folder terpilih secara default (tombol 'Import 6 bookmarks')", /Import 6 bookmarks/.test(await ev(`document.querySelector("[data-bookmark-preview]").innerText`)));
  await click(`[data-bookmark-folder="${belanja[0]}"] label`);
  const afterUncheck = await ev(`document.querySelector("[data-bookmark-preview]").innerText`);
  check("31.4", "centang Belanja dilepas -> tombol 'Import 3 bookmarks'", /Import 3 bookmarks/.test(afterUncheck), dump(afterUncheck));
  await shot("31c-belanja-dilepas");
  await click("[data-bookmark-preview] button", "Import 3");
  const done31 = await waitFor(() => ev(`document.querySelector("[data-bookmark-item]") ? document.querySelector("[data-bookmarks]")?.innerText ?? document.body.innerText : null`), 15_000);
  const msg31 = await ev(`document.querySelector("[data-bookmark-message]")?.innerText ?? ""`);
  const listText = String(done31 ?? "");
  await sleep(500);
  await shot("31d-setelah-impor");
  check("31.5", "hanya folder terpilih masuk (Kerja, Pribadi), Belanja tidak", /Folder Kerja/.test(listText) && /Folder Pribadi/.test(listText) && /Kerja Satu/.test(listText) && /Kerja Dua/.test(listText) && !/Belanja/.test(listText), `pesan: "${msg31}" | ${dump(listText)}`);
  await click("button", "Folder Pribadi"); await sleep(300);
  const listText2 = await ev(`document.body.innerText`);
  check("31.5b", "folder Pribadi berisi Pribadi Satu; tidak ada bookmark Belanja di mana pun", /Pribadi Satu/.test(listText2) && !/Belanja/.test(listText2));
  await shot("31d2-folder-diperluas");
  // bookmark membuka di tab itu
  const tabA = await ownerTab();
  await click("[data-bookmark-item]", "Kerja Satu");
  const opened = await waitFor(async () => { const st = await tabState(); return st && /kerja-1/.test(st.url ?? "") ? st : null; }, 20_000);
  check("31.6", "klik bookmark membuka halaman di tab itu", !!opened, `url=${opened?.url} judul=${opened?.title}`);
  await new Promise((r) => setTimeout(r, 1000)); check("31.7", "server uji menerima GET /bm/kerja-1 dari tab pemilik", hitsNow().some((h) => h.path === "/bm/kerja-1"));
  await shot("31e-bookmark-dibuka");

  // ================= 32: cookie JSON, satu domain =================
  // buka tab browser kedua agar halaman tab baru (tempat impor) tersedia
  await click("[aria-label='New tab']"); await sleep(500);
  await click("*", "Works browser");
  await waitFor(() => ev(`!!document.querySelector("[data-cookie-source-file], [data-cookies] button")`));
  await sleep(800);
  let tabB = null;
  await click("[data-cookies] button", "Import cookies");
  const d32 = dialog(join(S.fileDir, "cookies-uji.json"));
  await click("[data-cookie-source-file]");
  const prev32 = await waitFor(() => ev(`document.querySelector("[data-cookie-preview]")?.innerText ?? null`), 25_000);
  d32.kill(); await sleep(500);
  const p32 = String(prev32 ?? "");
  await shot("32a-pratinjau-cookie");
  check("32.1", "pratinjau cookie: domain + jumlah, tanpa nilai", new RegExp(`${S.HOST1}\\s*1`).test(p32) && new RegExp(`${S.HOST2}\\s*2`).test(p32) && !p32.includes(S.secrets.sid) && !p32.includes(S.secrets.other) && !/G-SECRET/.test(p32), dump(p32));
  const domBoxes = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll("[data-cookie-domain]")].map((e) => [e.getAttribute("data-cookie-domain"), e.querySelector("input[type=checkbox]")?.checked]))`));
  check("32.2", "kotak awal kosong (tidak ada domain tercentang) dan tombol 'Select sites to import'", domBoxes.length === 2 && domBoxes.every((d) => d[1] === false) && /Select sites to import/.test(p32), JSON.stringify(domBoxes));
  const html32 = await ev(`document.documentElement.outerHTML`);
  check("32.3", "nilai cookie tidak ada di DOM halaman", !html32.includes(S.secrets.sid) && !html32.includes(S.secrets.other));
  await click(`[data-cookie-domain="${S.HOST1}"] label`);
  const sel = await ev(`document.querySelector("[data-cookie-preview]").innerText`);
  check("32.4", "pilih satu domain -> tombol 'Import 1 cookie from 1 site'", /Import 1 cookie from 1 site/.test(sel), dump(sel));
  await shot("32b-domain-dipilih");
  await click("[data-cookie-commit]");
  const res32 = await waitFor(() => ev(`document.querySelector("[data-cookie-delete]") ? document.querySelector("[data-cookies]").innerText : null`), 15_000);
  await sleep(400); await shot("32c-setelah-impor-cookie");
  check("32.5", "cookie terimpor (tombol 'Delete imported data' muncul)", !!res32, dump(String(res32 ?? "")));

  // tab pemilik B: buka situs HOST1 (login) lewat bilah alamat
  const gotoUrl = async (target) => { await click("input[placeholder='Enter a web address']"); await ev(`document.querySelector("input[placeholder='Enter a web address']").select()`); await page.send("Input.insertText", { text: target }); await ev(`document.querySelector("form[data-browser-address]").requestSubmit()`); };
  await gotoUrl(url(S.HOST1, "/owner-check"));
  tabB = await waitFor(() => ownerTab());
  const own1 = await waitFor(async () => { const st = await stateOf(tabB); return st && /owner-check/.test(st.url ?? "") && st.title ? st : null; }, 20_000);
  await new Promise((r) => setTimeout(r, 1000)); check("32.6", "tab pemilik: situs HOST1 sudah login (cookie terkirim)", own1 && /LOGGED-IN/.test(own1.title ?? "") && hitsNow().some((h) => h.path === "/owner-check" && h.cookie === "(ada)"), `judul=${own1?.title}`);
  await shot("32d-tab-pemilik-login");
  await navTo(tabB, url(S.HOST2, "/owner-other"));
  const own2 = await waitFor(async () => { const st = await stateOf(tabB); return st && /owner-other/.test(st.url ?? "") && st.title ? st : null; }, 20_000);
  check("32.7", "domain yang TIDAK dipilih (HOST2) tidak login di tab pemilik", own2 && /ANON/.test(own2.title ?? "") && await waitFor(async () => hitsNow().some((h) => h.path === "/owner-other" && h.cookie === ""), 5000), `judul=${own2?.title}`);
  await navTo(tabA, url(S.HOST1, "/owner-tab-a"));
  const ownA = await waitFor(async () => { const st = await stateOf(tabA); return st && /owner-tab-a/.test(st.url ?? "") && st.title ? st : null; }, 20_000);
  check("32.8", "tab pemilik lain (tab pertama) juga memakai cookie impor", ownA && /LOGGED-IN/.test(ownA.title ?? ""), `judul=${ownA?.title}`);

  // ---- tab agen nyata (Gemini + plugin Playwright mode tab): TIDAK boleh membawa cookie ----
  const api = await ev(`({ base: window.works.apiBase, token: window.works.token })`);
  const J = async (path, init = {}) => { const r = await fetch(api.base + path, { ...init, headers: { Authorization: `Bearer ${api.token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) } }); const t = await r.text(); try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t }; } };
  const inst = await J("/api/plugins/install", { method: "POST", body: JSON.stringify({ source: "folder", location: join(repoRoot, "plugins", "playwright") }) });
  const appr = await J("/api/plugins/playwright/approve", { method: "POST" });
  const put = await J("/api/browser", { method: "PUT", body: JSON.stringify({ enabled: true, mode: "tab", sites: [] }) });
  await waitFor(async () => (await J("/api/browser")).body.tab_connected, 25_000);
  check("32.9a", "agen: plugin Playwright + mode tab siap", inst.status === 201 && put.status === 200 && Object.values(appr.body?.connected ?? {}).every(Boolean), `install=${inst.status} put=${put.status}`);
  const tools = []; let convId = null;
  const readStream = async (res) => { const dec = new TextDecoder(); let buf = "", text = ""; for await (const chunk of res.body) { buf += dec.decode(chunk, { stream: true }); let i; while ((i = buf.indexOf("\n\n")) >= 0) { const raw = buf.slice(0, i); buf = buf.slice(i + 2); const line = raw.split("\n").find((l) => l.startsWith("data:")); if (!line) continue; try { const f = JSON.parse(line.slice(5)); if (f.conversation_id && !convId) convId = f.conversation_id; if (f.type === "tool_activity") tools.push(`${String(f.name).replace("playwright_browser__", "")}:${f.status}`); if (["token", "text_delta", "segment_delta"].includes(f.type)) text += f.text ?? f.delta ?? f.content ?? ""; if (f.type === "error" || f.type === "response_error") text += ` [ERROR ${JSON.stringify(f).slice(0, 200)}]`; } catch { /* bukan JSON */ } } } return text; };
  const ask = async (message) => {
    const form = new URLSearchParams({ message, incognito: "false", user_name: "Uji" });
    const res = await fetch(`${api.base}/api/chat/stream`, { method: "POST", headers: { Authorization: `Bearer ${api.token}`, "Content-Type": "application/x-www-form-urlencoded" }, body: form });
    if (res.status !== 200) return `[HTTP ${res.status}]`;
    let text = await readStream(res);
    for (let round = 0; round < 8; round++) {
      if (!convId) convId = (await J("/api/conversations")).body?.[0]?.id ?? (await J("/api/conversations")).body?.conversations?.[0]?.id ?? null;
      const pending = convId ? (await J(`/api/conversations/${convId}/pending-question`)).body?.pending_question : null;
      if (!pending) break;
      const q = pending.questions?.[0] ?? pending; const options = q.options ?? pending.options ?? [];
      const allowed = JSON.stringify(pending).includes("works-g-site");
      const pick = allowed ? options.find((o) => /approve/i.test(o.id ?? "") && !/session/i.test(o.id ?? "")) ?? options[0] : options.find((o) => /deny/i.test(o.id ?? "")) ?? options[options.length - 1];
      console.log(`  [kartu] ${allowed ? "setuju" : "tolak"}: ${JSON.stringify(q.question ?? "").slice(0, 100)}`);
      const r2 = await fetch(`${api.base}/api/chat/ask-user-response`, { method: "POST", headers: { Authorization: `Bearer ${api.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ pending_id: pending.pending_id ?? pending.id, answers: [{ question: q.question ?? "Approval", selected: [pick?.id ?? "approve"] }] }) });
      if (r2.status !== 200) { text += ` [resume HTTP ${r2.status}]`; break; }
      text += await readStream(r2);
    }
    return text;
  };
  let answer = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    answer = await ask(`Buka ${url(S.HOST1, "/agent-check")} di browser, lalu salin persis baris yang diawali "STATUS:" dari halaman itu. Jangan lakukan hal lain.`);
    if (!answer.includes("rate_limited")) break;
    console.log("  kuota habis, tunggu 75 dtk"); await sleep(75_000);
  }
  const agentHit = hitsNow().find((h) => h.path === "/agent-check");
  check("32.9", "tab agen (Gemini nyata) membuka HOST1: server menerima permintaan TANPA cookie dan halaman melapor NOT LOGGED IN", agentHit && agentHit.cookie === "" && /NOT LOGGED IN/.test(answer), `cookie terkirim=${agentHit ? JSON.stringify(agentHit.cookie) : "tak ada hit"} | tool: ${tools.join(",")} | jawaban: ${dump(answer)}`);
  await shot("32e-agen-chat");

  // ================= 33: Delete imported data =================
  await click("[aria-label='New tab']"); await sleep(500);
  await click("*", "Works browser");
  await waitFor(() => ev(`!!document.querySelector("[data-cookie-delete]")`));
  await sleep(800);
  await shot("33a-sebelum-hapus");
  const before33 = await ev(`({ cookieDel: !!document.querySelector("[data-cookie-delete]"), bmDel: !!document.querySelector("[data-bookmark-delete]"), items: document.querySelectorAll("[data-bookmark-item]").length })`);
  check("33.0", "sebelum hapus: tombol Delete imported data ada di bagian Bookmarks dan Cookies", before33.cookieDel && before33.bmDel, JSON.stringify(before33));
  await click("[data-cookie-delete]");
  await sleep(1200);
  const cm = await ev(`document.querySelector("[data-cookies]").innerText`);
  await click("[data-bookmark-delete]");
  await sleep(1200);
  const bm = await ev(`document.querySelector("[data-bookmarks]")?.innerText ?? document.body.innerText`);
  await shot("33b-setelah-hapus");
  const after33 = await ev(`({ cookieDel: !!document.querySelector("[data-cookie-delete]"), bmDel: !!document.querySelector("[data-bookmark-delete]"), items: document.querySelectorAll("[data-bookmark-item]").length })`);
  check("33.1", "bookmark impor hilang (tombol hapus dan daftar bookmark tidak ada)", !after33.bmDel && after33.items === 0, `${JSON.stringify(after33)} | ${dump(bm)}`);
  check("33.2", "bagian Cookies: tombol hapus hilang", !after33.cookieDel, dump(cm));
  await navTo(tabB, url(S.HOST1, "/setelah-hapus"));
  const own3 = await waitFor(async () => { const st = await stateOf(tabB); return st && /setelah-hapus/.test(st.url ?? "") && st.title ? st : null; }, 20_000);
  await new Promise((r) => setTimeout(r, 1000)); check("33.3", "cookie impor hilang: HOST1 kembali anonim di tab pemilik", own3 && /ANON/.test(own3.title ?? "") && hitsNow().some((h) => h.path === "/setelah-hapus" && h.cookie === ""), `judul=${own3?.title}`);
  await navTo(tabA, url(S.HOST1, "/setelah-hapus-a"));
  const ownA2 = await waitFor(async () => { const st = await stateOf(tabA); return st && /setelah-hapus-a/.test(st.url ?? "") && st.title ? st : null; }, 20_000);
  check("33.4", "tab pemilik pertama juga anonim setelah hapus", ownA2 && /ANON/.test(ownA2.title ?? ""), `judul=${ownA2?.title}`);
} catch (error) {
  console.error(String(error?.stack ?? error).split("\n").slice(0, 4).join("\n"));
  check("run", false, String(error?.message ?? error));
} finally {
  writeFileSync(join(sessionDir, "hasil-g.json"), JSON.stringify(results, null, 1));
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}
