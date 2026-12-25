// Cache HTTP disk Chromium dimatikan hanya pada peluncuran tidak dipaket (docs/status/investigasi-renderer-lambat.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main = readFileSync(new URL("../src/main.mjs", import.meta.url), "utf8");

test("disable-http-cache: hanya saat !app.isPackaged", () => {
  const lines = main.split("\n").filter((line) => line.includes('"disable-http-cache"'));
  assert.equal(lines.length, 1);
  const run = new Function("app", lines[0]);
  for (const isPackaged of [false, true]) {
    const switches = [];
    run({ isPackaged, commandLine: { appendSwitch: (name) => switches.push(name) } });
    assert.deepEqual(switches, isPackaged ? [] : ["disable-http-cache"]);
  }
});
