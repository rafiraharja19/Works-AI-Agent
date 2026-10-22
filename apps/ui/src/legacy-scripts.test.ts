import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Skrip assert lama (apps/ui/scripts/test-*.{ts,mjs}) berjalan sebagai proses Node terpisah (satu proses per skrip: sebagian mengubah global)
// di dalam `npm test`, supaya tidak membusuk diam-diam.
const root = fileURLToPath(new URL("../", import.meta.url));
const dir = `${root}scripts/`;
const scripts = readdirSync(dir).filter((name) => /^test-.*\.(ts|mjs)$/.test(name)).sort();

describe("legacy assert scripts", () => {
  for (const name of scripts) {
    it(name, () => {
      const result = spawnSync(process.execPath, [`${dir}${name}`], { cwd: root, encoding: "utf8", timeout: 120_000 });
      expect(result.status, `${result.stdout}\n${result.stderr}`.slice(-1500)).toBe(0);
    }, 130_000);
  }
});
