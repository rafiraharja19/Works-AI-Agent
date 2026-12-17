// Usage: prop.mjs <send|decline> <tag> [judul baru]
import { connect, mem, sleep, log } from "./fase-34-15-uji-live-a-lib.mjs";
const [, , act, tag, title] = process.argv;
const c = await connect(); const { convId } = mem();
const n = async () => (await c.api("GET", `/api/conversations/${convId}`)).body;
log("kartu usulan?", await c.has("[data-side-proposal]"));
await c.shot(`${tag}-kartu`);
if (title) {
  await c.ev(`(() => { const i = document.querySelector('[data-side-proposal] input'); const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(i, ${JSON.stringify(title)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(300); await c.shot(`${tag}-judul-diedit`);
}
const before = JSON.stringify((await n()).messages?.length ?? "?");
log("main sebelum:", before);
log("klik", await c.clickText("[data-side-proposal]", act === "send" ? "Send" : "Don't send"));
await sleep(4000);
await c.shot(`${tag}-sesudah`);
log("main sesudah:", (await n()).messages?.length);
process.exit(0);
