import { connect, mem, log } from "./fase-34-15-uji-live-a-lib.mjs";
const c = await connect(); const { convId } = mem();
const p = (await c.api("GET", `/api/conversations/${convId}/pending-question`)).body?.pending_question;
if (!p) { log("tidak ada kartu"); process.exit(0); }
const q = p.questions[0].question;
log("approve", await c.ev(`(async()=>{const r=await fetch(window.works.apiBase+"/api/chat/ask-user-response",{method:"POST",headers:{Authorization:"Bearer "+window.works.token,"Content-Type":"application/json"},body:JSON.stringify({pending_id:${JSON.stringify(p.id)},answers:[{question:${JSON.stringify(q)},selected:["approve"]}]})}); window.__ap=r.text(); return r.status;})()`));
process.exit(0);
