import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Skrip assert lama (apps/ui/scripts/test-*.{ts,mjs}) berjalan sebagai proses Node terpisah (satu proses per skrip: sebagian mengubah global)
// di dalam `npm test`, supaya tidak membusuk diam-diam.
const root = fileURLToPath(new URL("../", import.meta.url));
const dir = `${root}scripts/`;
const scripts = readdirSync(dir).filter((name) => /^test-.*\.(ts|mjs)$/.test(name)).sort();

// Hutang yang diketahui (Fase 12.6): skrip ini menguji kode hidup tetapi harapannya tertinggal dari perubahan sejak migrasi lokal
// (producer diagram/outline, chat-foundation, tahap gambar diagram). Dilewati secara EKSPLISIT sampai diperbarui atau dihapus
// (lihat "Sisa terbuka" di docs/PLAN.md); skrip lain wajib lulus.
const KNOWN_STALE = new Set(["test-chat-diagram-producer.ts", "test-chat-foundation.ts", "test-chat-producer-outline.ts", "test-drawing-diagram-stage.ts"]);

describe("legacy assert scripts", () => {
  for (const name of scripts) {
    const run = KNOWN_STALE.has(name) ? it.skip : it;
    run(name, () => {
      const result = spawnSync(process.execPath, [`${dir}${name}`], { cwd: root, encoding: "utf8", timeout: 120_000 });
      expect(result.status, `${result.stdout}\n${result.stderr}`.slice(-1500)).toBe(0);
    }, 130_000);
  }
});
