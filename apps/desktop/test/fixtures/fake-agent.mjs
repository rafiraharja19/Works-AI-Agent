// Agent CLI palsu untuk uji Electron 34.5c: mencatat argv, memeriksa berkas --settings, dan mengirim status lewat OSC 7501.
// Perintah dari stdin (satu baris): perm -> waiting, ok -> idle, done -> done, boom -> error, exit -> keluar.
import { appendFileSync, existsSync } from "node:fs";

const name = process.argv[2];
const args = process.argv.slice(3);
const at = args.indexOf("--settings");
const settings = at >= 0 ? args[at + 1] : null;
const log = process.env.FAKE_AGENT_LOG;
if (log) appendFileSync(log, `${JSON.stringify({ name, args, settings, exists: settings ? existsSync(settings) : null, pid: process.pid })}\n`);
const osc = (status) => process.stdout.write(`\x1b]7501;${status}\x07`);
console.log(`FAKE-AGENT ${name} ${JSON.stringify(args)}`);
if (settings) console.log(`SETTINGS-EXISTS:${existsSync(settings)}`);
setTimeout(() => osc("working"), 500);
process.stdin.setEncoding("utf8");
let buffer = "";
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  for (const line of buffer.split(/\r?\n|\r/).slice(0, -1)) {
    const word = line.trim();
    if (word === "perm") osc("waiting");
    else if (word === "ok") osc("idle");
    else if (word === "done") osc("done");
    else if (word === "boom") osc("error");
    else if (word === "exit") process.exit(0);
  }
  buffer = buffer.split(/\r?\n|\r/).at(-1);
});
setInterval(() => {}, 1 << 30);
