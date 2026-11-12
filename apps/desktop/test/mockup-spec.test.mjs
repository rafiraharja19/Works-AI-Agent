/** Uji scripts/mockup-spec.mjs: keluaran deterministik (hash sama tiap jalan) dan folder docs sesuai mockup. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { buildSpec, defaultInput, defaultOut, writeSpec } from "../../../scripts/mockup-spec.mjs";

const html = readFileSync(defaultInput, "utf8");
const tmp = mkdtempSync(join(tmpdir(), "works-mockup-spec-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const hashFiles = (files) => {
  const h = createHash("sha256");
  for (const [name, content] of files) h.update(name).update("\0").update(content).update("\0");
  return h.digest("hex");
};

const hashDir = (dir) => {
  const h = createHash("sha256");
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
    h.update(name).update("\0").update(readFileSync(join(dir, name))).update("\0");
  }
  return h.digest("hex");
};

test("12 seksi menjadi 12 berkas plus _root.md", () => {
  const { files, sectionCount } = buildSpec(html);
  assert.equal(sectionCount, 12);
  assert.equal(files.size, 13);
  assert.ok(files.has("_root.md"));
});

test("dua kali bangun dari mockup yang sama memberi hash identik", () => {
  assert.equal(hashFiles(buildSpec(html).files), hashFiles(buildSpec(html).files));
});

test("dua kali tulis ke folder berbeda memberi hash folder identik", () => {
  const a = join(tmp, "a");
  const b = join(tmp, "b");
  writeSpec(buildSpec(html).files, a);
  writeSpec(buildSpec(html).files, b);
  assert.equal(hashDir(a), hashDir(b));
});

test("folder docs/design/mockup-14b-spec sama dengan hasil skrip (cegah basi)", () => {
  const { files } = buildSpec(html);
  assert.deepEqual(readdirSync(defaultOut).filter((f) => f.endsWith(".md")).sort(), [...files.keys()].sort());
  for (const [name, content] of files) {
    assert.equal(readFileSync(join(defaultOut, name), "utf8"), content, `${name} basi: jalankan node scripts/mockup-spec.mjs`);
  }
});
