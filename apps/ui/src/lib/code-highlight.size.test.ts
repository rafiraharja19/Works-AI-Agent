// @vitest-environment node
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

/** Batas pemilik (2026-11-11): chunk awal ≤ 70 KB gzip (core + mesin JS + tema Claude); tema dan grammar lain malas. */
const MAX_INITIAL_GZIP = 70 * 1024;

describe("ukuran paket Shiki", () => {
  it("chunk awal highlighter ≤ 70 KB gzip dan tema/grammar menjadi chunk terpisah", async () => {
    const entry = fileURLToPath(new URL("./code-highlight.ts", import.meta.url));
    const r = await build({ entryPoints: [entry], bundle: true, splitting: true, format: "esm", outdir: "out", minify: true, write: false, metafile: true, logLevel: "silent" });
    const outs = r.metafile.outputs;
    const files = new Map(r.outputFiles.map((f) => [f.path.replaceAll("\\", "/").replace(/^.*\/out\//, "out/"), f.contents]));
    // Chunk awal = berkas masuk + semua import statis transitifnya (import dinamis tidak dihitung).
    const initial = new Set<string>();
    const walk = (k: string) => {
      if (initial.has(k)) return;
      initial.add(k);
      for (const i of outs[k].imports) if (i.kind === "import-statement" && outs[i.path]) walk(i.path);
    };
    walk(Object.keys(outs).find((k) => outs[k].entryPoint?.endsWith("code-highlight.ts"))!);
    const gz = [...initial].reduce((n, k) => n + gzipSync(files.get(k)!, { level: 9 }).length, 0);
    expect(gz).toBeGreaterThan(40 * 1024); // jaga-jaga: pemilihan chunk salah (mesin harus ikut terhitung)
    expect(gz, `chunk awal ${(gz / 1024).toFixed(1)} KB gzip`).toBeLessThanOrEqual(MAX_INITIAL_GZIP);
    expect(r.outputFiles.length).toBeGreaterThan(70); // 28 tema + 46 grammar + ... masing-masing malas
  }, 60000);
});
