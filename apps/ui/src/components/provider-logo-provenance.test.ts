import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRAND_LOGOS, KNOWN_PROVIDER_LOGOS } from "@/components/provider-logo";

const dir = new URL("../assets/logos/", import.meta.url);
const provenance = readFileSync(new URL("PROVENANCE.md", dir), "utf8");
const providerLogoSource = readFileSync(new URL("../components/provider-logo.tsx", import.meta.url), "utf8");

describe("PROVENANCE logo (30.5)", () => {
  it("tiap id penyedia dikenal punya baris", () => {
    for (const id of KNOWN_PROVIDER_LOGOS) expect(provenance, id).toMatch(new RegExp(`^\\| ${id} \\|`, "m"));
  });
  it("tiap kunci BRAND_LOGOS punya berkas aset, baris PROVENANCE.md, dan kebersihan SVG", () => {
    const assetImports = new Map<string, string>();
    for (const [, varName, fileName] of providerLogoSource.matchAll(
      /import\s+(\w+)\s+from\s+"@\/assets\/logos\/([^"?]+)(?:\?raw)?";/g,
    )) {
      assetImports.set(varName!, fileName!);
    }

    const bad = /<script|\son[a-z]+\s*=|foreignObject|href\s*=|<image|<!ENTITY|<!DOCTYPE|<!--|<style|<metadata|sodipodi|inkscape|<use|<animate|<set\b|javascript:|url\(\s*[\x27"]?\s*https?:|<a[\s>]|<iframe|<embed|<object|data:/i;

    for (const [brandId, entry] of Object.entries(BRAND_LOGOS)) {
      expect(entry.svg || entry.src, brandId).toBeTruthy();

      // Cocokkan entri BRAND_LOGOS ke nama berkas impor di provider-logo.tsx.
      const brandLinePattern = new RegExp(`\\b${brandId}:\\s*\\{[^}]*\\b(?:svg|src):\\s*(\\w+)`);
      const match = providerLogoSource.match(brandLinePattern);
      expect(match, `${brandId} harus memetakan svg/src di BRAND_LOGOS`).not.toBeNull();
      const fileName = assetImports.get(match![1]!);
      expect(fileName, `${brandId} -> ${match![1]}`).toBeTruthy();

      const fileUrl = new URL(fileName!, dir);
      expect(existsSync(fileUrl), `${brandId} berkas ${fileName}`).toBe(true);
      expect(provenance, `${brandId} -> ${fileName}`).toContain(fileName!);

      const rawBytes = readFileSync(fileUrl);
      const hash = createHash("sha256").update(rawBytes).digest("hex");
      expect(provenance, `${brandId} (${fileName})`).toContain(`| \`${fileName}\` | ${hash} |`);

      if (fileName!.endsWith(".svg")) {
        const text = rawBytes.toString("utf8");
        expect(text, fileName!).not.toMatch(bad);
        expect(text, fileName!).toMatch(/viewBox="/);
      }
    }
  });
  it("tiap berkas logo di assets/logos punya baris", () => {
    for (const file of readdirSync(dir).filter((name) => /\.(svg|png)$/.test(name))) expect(provenance, file).toContain(file);
  });
  it("SVG aset bebas pola berbahaya dan punya viewBox", () => {
    const bad = /<script|\son[a-z]+\s*=|foreignObject|href\s*=|<image|<!ENTITY|<!DOCTYPE|<!--|<style|<metadata|sodipodi|inkscape|<use|<animate|<set\b|javascript:|url\(\s*[\x27"]?\s*https?:|<a[\s>]|<iframe|<embed|<object|data:/i;
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".svg"))) {
      const text = readFileSync(new URL(file, dir), "utf8");
      expect(text, file).not.toMatch(bad);
      expect(text, file).toMatch(/viewBox="/);
    }
  });

  it("id internal SVG unik antar berkas (inline berulang)", () => {
    const seen = new Map<string, string>();
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".svg"))) {
      for (const [, id] of readFileSync(new URL(file, dir), "utf8").matchAll(/\sid="([^"]+)"/g)) {
        expect(seen.get(id!), `${id} di ${file} dan ${seen.get(id!)}`).toBeUndefined();
        seen.set(id!, file);
      }
    }
  });
  it("hash SHA-256 tiap berkas logo cocok dengan PROVENANCE.md", () => {
    for (const file of readdirSync(dir).filter((name) => /\.(svg|png)$/.test(name))) {
      const hash = createHash("sha256").update(readFileSync(new URL(file, dir))).digest("hex");
      expect(provenance, file).toContain(`| \`${file}\` | ${hash} |`);
    }
  });
});
