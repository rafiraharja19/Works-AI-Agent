import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gerbang Fase 14 (works-design.md §1, §13 butir 1, dan Lampiran A A4): satu pane Settings paling banyak punya satu tombol primary.
 * Sejak 22U U-0 bawaan `Button` = `secondary`; primary = `variant="primary"` yang ditulis eksplisit. Aksi kepala pane (Add provider, Allow folder, Back up now, New profile, ...) memegang primary;
 * submit per kartu dan aksi baris memakai `variant="secondary"`.
 */
const DIR = import.meta.dirname;

function openingTags(source: string, tag: string): string[] {
  const tags: string[] = [];
  const pattern = new RegExp(`<${tag}(?=[\\s/>])`, "g");
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    let depth = 0;
    let index = match.index;
    for (; index < source.length; index += 1) {
      const char = source[index];
      if (char === "{") depth += 1;
      else if (char === "}") depth -= 1;
      else if (char === ">" && depth === 0 && source[index - 1] !== "=") break;
    }
    tags.push(source.slice(match.index, index + 1));
  }
  return tags;
}

describe("Settings: satu tombol primary per pane", () => {
  const files = readdirSync(DIR).filter((name) => /-section\.tsx$/.test(name));
  it("ada pane yang dipindai", () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
  });
  for (const file of files) {
    it(`${file}: paling banyak satu <Button> primary bawaan`, () => {
      const primaries = openingTags(readFileSync(join(DIR, file), "utf8"), "Button").filter((tag) => /\bvariant="primary"/.test(tag));
      // keys-section dirender sekali per kunci (6 baris): tombolnya tidak boleh primary sama sekali.
      const max = file === "keys-section.tsx" ? 0 : 1;
      expect(primaries.map((tag) => tag.replace(/\s+/g, " ").slice(0, 70))).toHaveLength(Math.min(primaries.length, max));
    });
  }
});

describe("22.2-r: Add provider adalah satu-satunya primary pane Models & keys", () => {
  it("Add provider primary; Add model dan tombol baris secondary", () => {
    const source = readFileSync(join(DIR, "providers-section.tsx"), "utf8");
    const primaries = openingTags(source, "Button").filter((tag) => /\bvariant="primary"/.test(tag));
    expect(primaries).toHaveLength(1);
    expect(source).toMatch(/variant="primary" onClick=\{\(\) => setEditing\("new"\)\}>Add provider</);
  });
});

describe("22U U-0: primary eksplisit di semua rute dan komponen", () => {
  const SRC = join(DIR, "..", "..");
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? walk(join(dir, entry.name)) : /\.tsx$/.test(entry.name) && !/\.test\./.test(entry.name) ? [join(dir, entry.name)] : [],
    );
  const files = walk(SRC);
  it("memindai semua berkas tsx", () => {
    expect(files.length).toBeGreaterThan(100);
  });
  it("tiap <Button> menulis variant (primary tidak lagi bawaan)", () => {
    const bare = files.flatMap((file) =>
      openingTags(readFileSync(file, "utf8"), "Button")
        .filter((tag) => !/\bvariant=/.test(tag))
        .map((tag) => `${file.slice(SRC.length)}: ${tag.replace(/\s+/g, " ").slice(0, 60)}`),
    );
    expect(bare).toEqual([]);
  });
  // Dialog, kartu pertanyaan, dan alert-dialog adalah tampilan sendiri; halaman Tasks/Knowledge dan semua rute lain paling banyak satu per berkas.
  const OWN_VIEW = /(dialog|question-card|prompt|date-time-field|subagent-icon-picker|confirm)/;
  it("paling banyak satu variant=\"primary\" per berkas tampilan", () => {
    const many = files
      .filter((file) => !OWN_VIEW.test(file))
      .map((file) => [file.slice(SRC.length), openingTags(readFileSync(file, "utf8"), "Button").filter((tag) => /\bvariant="primary"/.test(tag)).length] as const)
      .filter(([, count]) => count > 1);
    expect(many).toEqual([]);
  });
});
