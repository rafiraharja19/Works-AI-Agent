import { describe, expect, it } from "vitest";
import { PRISM_MODULE_FOR } from "./prism-language-map";
import { LANG_LOADERS, SHIKI_LANG_FOR, highlightCode } from "./code-highlight";

const NO_GRAMMAR = ["abnf", "dot", "ebnf", "plantuml"];
const SAMPLE = 'import x from "y"\nfunction f(a) { return a + 1 } // note\n<div class="a">text</div>\nkey: value\n# comment\nSELECT 1;\n';

describe("code-highlight", () => {
  it("covers exactly the Works languages; the 4 without a Shiki grammar are null", () => {
    expect(Object.keys(SHIKI_LANG_FOR).sort()).toEqual(Object.keys(PRISM_MODULE_FOR).sort());
    expect(Object.keys(SHIKI_LANG_FOR).filter((k) => SHIKI_LANG_FOR[k] === null).sort()).toEqual(NO_GRAMMAR);
    for (const id of Object.values(SHIKI_LANG_FOR)) if (id) expect(LANG_LOADERS[id], id).toBeTypeOf("function");
  });

  it("returns null (plain) for languages without a grammar and for unknown languages", async () => {
    for (const l of [...NO_GRAMMAR, "klingon"]) expect(await highlightCode("x", l, "nord", "dark")).toBeNull();
  });

  // Tes ini yang mencatat bahasa yang butuh Oniguruma: bila gagal, bahasa itu harus dijatuhkan ke polos (SHIKI_LANG_FOR -> null).
  it.each(Object.entries(SHIKI_LANG_FOR).filter(([, id]) => id))("JS engine loads and tokenizes %s", async (lang) => {
    const r = await highlightCode(SAMPLE, lang, "github-dark", "dark");
    expect(r, `${lang} butuh Oniguruma?`).not.toBeNull();
    expect(r!.lines.flat().length).toBeGreaterThan(0);
    expect(r!.lines.map((l) => l.map((t) => t.content).join("")).join("\n")).toBe(SAMPLE.replace(/\n$/, "\n"));
    // grammar besar (cpp) butuh 36-44 dtk di runner lokal yang sibuk (CI PR 690, 2026-11-19)
  }, 90_000);
});
