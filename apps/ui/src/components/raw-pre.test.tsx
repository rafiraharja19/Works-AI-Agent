// 14b 9.9c: tidak ada <pre> mentah di luar CodeView; pengecualian terdaftar harus sama dengan PRE_EXCEPTION_FILES di eslint.config.js.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
const ALLOWED = new Set(["components/code-view.tsx", "components/chat-code-block.tsx", "components/chat-attachment-tile.tsx"]);

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name) ? [p] : [];
  });
}

describe("<pre> mentah", () => {
  const offenders = walk(SRC)
    .filter((f) => /<pre[\s>]/.test(readFileSync(f, "utf8")))
    .map((f) => relative(SRC, f).split(sep).join("/"));

  it("hanya muncul di berkas pengecualian terdaftar", () => {
    expect(offenders.filter((f) => !ALLOWED.has(f))).toEqual([]);
  });

  it("daftar pengecualian sama dengan eslint.config.js", () => {
    const cfg = readFileSync(join(SRC, "..", "eslint.config.js"), "utf8");
    const listed = [...cfg.matchAll(/"src\/(components\/[\w.-]+\.tsx)"/g)].map((m) => m[1]);
    for (const f of ALLOWED) expect(listed).toContain(f);
  });
});
