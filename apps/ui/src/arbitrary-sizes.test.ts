import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error modul JS untuk ESLint, tanpa tipe
import { ARBITRARY_SIZES, ARBITRARY_SIZE_PATTERN } from "../eslint-arbitrary-sizes.js";

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [readFileSync(p, "utf8")] : [];
  });
}

describe("daftar ukuran arbitrer (29 R1 / 30 R7)", () => {
  const used = new Set<string>();
  for (const text of sources(join(__dirname))) for (const m of text.matchAll(new RegExp(ARBITRARY_SIZE_PATTERN, "g"))) used.add(m[0]);
  const listed = Object.keys(ARBITRARY_SIZES as Record<string, string>);

  it("tiap entri masih dipakai (tanpa entri yatim)", () => {
    expect(listed.filter((k) => !used.has(k))).toEqual([]);
  });
  it("tiap entri punya alasan", () => {
    expect(listed.filter((k) => !(ARBITRARY_SIZES as Record<string, string>)[k].trim())).toEqual([]);
  });
  it("pola menangkap varian dan abaikan ekspresi layout", () => {
    const re = new RegExp(ARBITRARY_SIZE_PATTERN, "g");
    expect([..."a:h-[30px] -mt-[0.5px] w-[calc(100%-1rem)] py-[7px] size-3".matchAll(re)].map((m) => m[0])).toEqual(["h-[30px]", "-mt-[0.5px]", "py-[7px]"]);
  });
});
