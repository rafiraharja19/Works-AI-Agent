import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import afterPack, { allowedFiles, packedProblems } from "../scripts/check-packed-agent.mjs";

const FILTER = ["**/*", "!**/.venv", "!**/__pycache__/**", "!docs/**", "!test_*.py"];

function packed(files) {
  const root = mkdtempSync(join(tmpdir(), "works-packed-"));
  const agent = join(root, "resources", "agent");
  for (const file of files) {
    mkdirSync(join(agent, file, ".."), { recursive: true });
    writeFileSync(join(agent, file), "x");
  }
  return { root, agent };
}
const context = (root) => ({ appOutDir: root, packager: { config: { extraResources: [{ to: "agent", filter: FILTER }] } } });

test("kemasan: daftar yang boleh = berkas terlacak yang lolos filter, plus subagent-icons.json", () => {
  const allowed = allowedFiles(FILTER);
  for (const file of ["main.py", "requirements.lock", "store/db.py", "subagent-icons.json"]) assert.ok(allowed.has(file), file);
  assert.equal([...allowed].some((file) => /^(docs\/|test_.*\.py$)/.test(file)), false);
});

test("kemasan: berkas terlacak lolos", () => {
  const { root } = packed(["main.py", "store/db.py", "subagent-icons.json"]);
  try {
    afterPack(context(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("kemasan: sisa lokal dan tautan menggagalkan; tautan tidak diikuti dan targetnya utuh", () => {
  const { root, agent } = packed(["main.py", ".env.local", "server.pem", "works.db", "audit-notes.md", ".pytest_cache/v/x", "test_store.py"]);
  const outside = mkdtempSync(join(tmpdir(), "works-packed-target-"));
  writeFileSync(join(outside, "claude.exe"), "x");
  symlinkSync(outside, join(agent, ".venv"), "junction");
  try {
    assert.deepEqual(packedProblems(agent, allowedFiles(FILTER)).sort(), [
      "link: .venv",
      ...[".env.local", ".pytest_cache/v/x", "audit-notes.md", "server.pem", "test_store.py", "works.db"].map((file) => `not a tracked, allowed file: ${file}`),
    ]);
    assert.throws(() => afterPack(context(root)), /7 entries that must not ship/);
    assert.ok(existsSync(join(outside, "claude.exe")));
  } finally {
    rmSync(join(agent, ".venv"), { force: true, recursive: false });
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});
