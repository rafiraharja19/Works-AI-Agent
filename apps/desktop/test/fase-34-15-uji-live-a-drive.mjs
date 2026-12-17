// Jalankan satu pesan di side chat dan setujui kartu berturut-turut (label dari argv), catat waktu tiap fase.
import { connect, sleep, log } from "./fase-34-15-uji-live-a-lib.mjs";
const [, , message, attachArg, choice = "Allow once", tag = "drive", maxCards = "6"] = process.argv;
const { BASE } = await import("./fase-34-15-uji-live-a-lib.mjs");
const c = await connect();
const T0 = Date.now(); const el = () => Math.round((Date.now() - T0) / 1000);
const sent = await c.typeSide(message, attachArg === "attach" ? [BASE.replace(/\//g, "\\") + "\\attach\\a.txt"] : []);
log(`[${el()}s] terkirim=${sent}`);
let cards = 0, lastSlow = false;
const tools = [];
for (let n = 0; n < 200; n++) {
  await sleep(2500);
  const t = await c.sideText();
  const slow = /responding slowly/.test(t);
  if (slow !== lastSlow) { log(`[${el()}s] slow=${slow}`); lastSlow = slow; }
  if (await c.has("[data-side-chat-question]")) {
    const card = await c.ev(`document.querySelector("[data-side-chat-question] [data-detail]")?.innerText.replace(/\\s+/g," ").slice(0,260)`);
    log(`[${el()}s] KARTU #${++cards}: ${card}`);
    await c.shot(`${tag}-kartu${cards}`);
    if (cards > Number(maxCards)) break;
    const label = choice.split(",")[Math.min(cards - 1, choice.split(",").length - 1)];
    const ok = await c.ev(`(() => { const b = [...document.querySelectorAll("[data-side-chat-question] [data-option], [data-side-chat-question] button")].find(x => x.textContent.replace(/^\\d/,"").trim().startsWith(${JSON.stringify(label)})); if (!b) return false; const r=b.getBoundingClientRect(); window.__pt={x:r.left+r.width/2,y:r.top+r.height/2}; return true; })()`);
    if (!ok) { log("tombol tidak ada", label); break; }
    const p = await c.ev("window.__pt");
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await c.page.send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
    log(`[${el()}s] klik "${label}"`);
    await sleep(3000);
    continue;
  }
  if (!/Working…|still working|busy, retrying/.test(t) && n > 2) { log(`[${el()}s] selesai`); break; }
}
log("TEKS:", (await c.sideText()).replace(/\n+/g, " | ").slice(0, 1500));
await c.shot(`${tag}-akhir`);
process.exit(0);
