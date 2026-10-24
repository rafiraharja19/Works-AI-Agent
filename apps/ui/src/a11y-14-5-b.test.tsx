import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = import.meta.dirname;

function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !full.endsWith(join("lib", "confirm.tsx")) ? [full] : [];
  });
}

/** Teks panggilan `confirmAction(...)` lengkap sampai kurung penutup yang seimbang. */
function confirmCalls(source: string): string[] {
  const calls: string[] = [];
  const pattern = /confirmAction\(/g;
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    let depth = 0;
    let index = match.index + "confirmAction".length;
    for (; index < source.length; index += 1) {
      const char = source[index];
      if (char === "(") depth += 1;
      else if (char === ")" && --depth === 0) break;
    }
    calls.push(source.slice(match.index, index + 1));
  }
  return calls;
}

describe("14.5-b: konfirmasi spesifik", () => {
  it("setiap pemanggil confirmAction memberi title dan confirmLabel sendiri", () => {
    const generic: string[] = [];
    let total = 0;
    for (const file of sourceFiles()) {
      for (const call of confirmCalls(readFileSync(file, "utf8"))) {
        total += 1;
        if (!/title:\s*["'`]/.test(call) || !/confirmLabel:\s*["'`]/.test(call)) generic.push(`${file.slice(SRC.length + 1)}: ${call.replace(/\s+/g, " ").slice(0, 70)}`);
      }
    }
    expect(total).toBeGreaterThanOrEqual(20);
    expect(generic).toEqual([]);
  });

  it("judul berupa pertanyaan dan tombol berupa kata kerja tunggal, bukan kata generik", () => {
    const bad: string[] = [];
    for (const file of sourceFiles()) {
      for (const call of confirmCalls(readFileSync(file, "utf8"))) {
        const title = /title:\s*["'`]([^"'`]*)["'`]/.exec(call)?.[1] ?? "";
        const label = /confirmLabel:\s*["'`]([^"'`]*)["'`]/.exec(call)?.[1] ?? "";
        if (!title.endsWith("?") || /^(are you sure|please confirm)\??$/i.test(title)) bad.push(`judul "${title}"`);
        if (/^(ok|yes|confirm|continue)$/i.test(label) || label.trim().split(/\s+/).length > 2) bad.push(`tombol "${label}"`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("menghapus API key dan mencabut folder sekarang meminta konfirmasi", () => {
    const keys = readFileSync(join(SRC, "components/settings/keys-section.tsx"), "utf8");
    const access = readFileSync(join(SRC, "components/settings/access-section.tsx"), "utf8");
    expect(keys).toMatch(/confirmAction\([\s\S]*title:\s*"Remove API key\?"[\s\S]*confirmLabel:\s*"Remove"/);
    expect(access).toMatch(/confirmAction\([\s\S]*title:\s*"Revoke folder access\?"[\s\S]*confirmLabel:\s*"Revoke"/);
  });
});
