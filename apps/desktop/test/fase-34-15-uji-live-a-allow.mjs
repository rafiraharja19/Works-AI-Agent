import { connect, sleep, log } from "./fase-34-15-uji-live-a-lib.mjs";
const label = process.argv[2] ?? "Allow once";
const tag = process.argv[3] ?? "allow";
const c = await connect();
await c.shot(tag + "-antes");
const ok = await c.ev(`(() => { const b = [...document.querySelectorAll("[data-side-chat-question] [data-option], [data-side-chat-question] button")].find(x => x.textContent.replace(/^\\d/,"").trim().startsWith(${JSON.stringify(label)})); if (!b) return false; b.scrollIntoView({block:"center"}); const r=b.getBoundingClientRect(); window.__pt={x:r.left+r.width/2,y:r.top+r.height/2}; return true; })()`);
log("tombol", label, ok);
if (ok) { const p = await c.ev("window.__pt"); for (const type of ["mouseMoved","mousePressed","mouseReleased"]) await c.page.send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: type==="mouseMoved"?"none":"left", buttons: type==="mousePressed"?1:0, clickCount: 1 }); }
const t0 = Date.now();
for (let i = 0; i < Number(process.env.N ?? 30); i++) {
  await sleep(4000);
  const run = await c.has('[data-side-composer] button[aria-label="Stop"]');
  const t = await c.sideText();
  log(" t+", Math.round((Date.now()-t0)/1000), "run=", run, "slow=", /responding slowly/.test(t), "failed=", /not_a_file|Failed/.test(t), "q=", await c.has("[data-side-chat-question]"));
  if (!run && !(await c.has("[data-side-chat-question]")) && i > 1) break;
}
log("TEKS:", (await c.sideText()).replace(/\n+/g," | ").slice(0, 1500));
await c.shot(tag + "-sesudah");
process.exit(0);
