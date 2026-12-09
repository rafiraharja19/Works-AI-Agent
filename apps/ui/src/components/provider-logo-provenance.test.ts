import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KNOWN_PROVIDER_LOGOS } from "@/components/provider-logo";

const dir = new URL("../assets/logos/", import.meta.url);
const provenance = readFileSync(new URL("PROVENANCE.md", dir), "utf8");

describe("PROVENANCE logo (30.5)", () => {
  it("tiap id penyedia dikenal punya baris", () => {
    for (const id of KNOWN_PROVIDER_LOGOS) expect(provenance, id).toMatch(new RegExp(`^\\| ${id} \\|`, "m"));
  });
  it("tiap berkas logo di assets/logos punya baris", () => {
    for (const file of readdirSync(dir).filter((name) => /\.(svg|png)$/.test(name))) expect(provenance, file).toContain(file);
  });
  it("SVG aset bebas pola berbahaya dan punya viewBox", () => {
    const bad = /<script|\son[a-z]+\s*=|foreignObject|href\s*=|<image|<!ENTITY|<!DOCTYPE|<!--|<style|<metadata|sodipodi|inkscape/i;
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".svg"))) {
      const text = readFileSync(new URL(file, dir), "utf8");
      expect(text, file).not.toMatch(bad);
      expect(text, file).toMatch(/viewBox="/);
    }
  });
});
