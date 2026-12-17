import { connect, mem, sleep, log, BASE } from "./fase-34-15-uji-live-a-lib.mjs";
const c = await connect(); const { convId } = mem();
const msg = process.argv[2];
// pemicu main lewat fetch di halaman (tidak ditunggu): stream tetap hidup di backend
await c.ev(`(() => { const f = new URLSearchParams({ message: ${JSON.stringify(msg)}, incognito: "false", user_name: "Uji", conversation_id: ${JSON.stringify(convId)} }); fetch(window.works.apiBase + "/api/chat/stream", { method: "POST", headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/x-www-form-urlencoded" }, body: f }).then(async r => { window.__mainOut = ""; for await (const ch of r.body) window.__mainOut += new TextDecoder().decode(ch); window.__mainDone = true; }); return true; })()`);
await sleep(8000);
log("pending main:", JSON.stringify((await c.api("GET", `/api/conversations/${convId}/pending-question`)).body).slice(0, 300));
log("active?", JSON.stringify((await c.api("GET", "/api/activity?status=running&limit=3")).body).slice(0, 300));
process.exit(0);
