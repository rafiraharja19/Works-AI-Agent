// Pagar kemasan: `resources/agent` hanya boleh berisi berkas services/agent yang dilacak git dan lolos filter electron-builder.yml,
// ditambah subagent-icons.json, tanpa tautan apa pun. Dipasang sebagai hook `afterPack`, jadi `npm run dist` gagal bila dilanggar.
// Hanya membaca: tautan dilaporkan, tidak pernah diikuti atau dihapus.
import { execFileSync } from "node:child_process";
import { lstatSync, readdirSync } from "node:fs";
import { dirname, join, matchesGlob, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const agentSource = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "services", "agent");

/** Berkas yang boleh ada: dilacak git, tidak terkena pola `!...` dari filter, plus salinan subagent-icons.json. */
export function allowedFiles(filter, source = agentSource) {
  const excluded = filter.filter((pattern) => pattern.startsWith("!")).map((pattern) => pattern.slice(1));
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: source, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0");
  return new Set([...tracked.filter((file) => file && !excluded.some((pattern) => matchesGlob(file, pattern))), "subagent-icons.json"]);
}

export function packedProblems(packed, allowed) {
  if (lstatSync(packed).isSymbolicLink()) return [`link: ${packed}`];
  const problems = [];
  const walk = (folder, prefix) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isSymbolicLink()) problems.push(`link: ${name}`);
      else if (entry.isDirectory()) walk(join(folder, entry.name), `${name}/`);
      else if (!allowed.has(name)) problems.push(`not a tracked, allowed file: ${name}`);
    }
  };
  walk(packed, "");
  return problems;
}

export function assertPacked(packed, allowed) {
  const problems = packedProblems(packed, allowed);
  if (!problems.length) return;
  const shown = problems.slice(0, 20).join("\n  ");
  throw new Error(`${packed} has ${problems.length} entries that must not ship. Remove them from services/agent (unlink links, never delete through them):\n  ${shown}`);
}

export default function afterPack({ appOutDir, packager }) {
  const agent = packager.config.extraResources.find((entry) => entry.to === "agent");
  assertPacked(join(appOutDir, "resources", "agent"), allowedFiles(agent.filter));
}
