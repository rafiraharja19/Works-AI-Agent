import { connect, openLayout, layout, remember, mem, log } from "./fase-34-15-uji-live-a-lib.mjs";
const c = await connect();
const { convId, anchorId, sideId } = mem();
if (sideId) await c.api("DELETE", `/api/conversations/${convId}/side-chats/${sideId}`);
const sc = await c.api("POST", `/api/conversations/${convId}/side-chats`, { anchor_message_id: anchorId, messages: [], title: process.argv[2] ?? "Plan check" });
remember({ sideId: sc.body.side_chat.id });
await openLayout(c, layout({ convId, sideId: sc.body.side_chat.id }));
log("side", sc.body.side_chat.id);
process.exit(0);
