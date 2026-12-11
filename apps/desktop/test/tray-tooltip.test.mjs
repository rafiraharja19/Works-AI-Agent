// R17 (audit Fase 31): tooltip tray dan baris menu Remote memakai satu sumber, state.remoteOn; keep-awake (awakeId) bukan "remote access on".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { trayTooltip } from "../src/waiting-count.mjs";

const main = readFileSync(new URL("../src/main.mjs", import.meta.url), "utf8");

test("trayTooltip: remote hanya muncul bila remoteOn true", () => {
  assert.notEqual(trayTooltip({ remoteOn: true }), trayTooltip({ remoteOn: false }));
  assert.equal(trayTooltip({ remoteOn: null }), trayTooltip({ remoteOn: false }));
});

test("main.mjs: semua tooltip tray lewat updateTrayTooltip dari state.remoteOn, tanpa awakeId", () => {
  assert.equal([...main.matchAll(/trayTooltip\(/g)].length, 1, "satu-satunya pemanggil trayTooltip adalah updateTrayTooltip");
  assert.match(main, /remoteOn: state\.remoteOn === true/);
  assert.doesNotMatch(main, /trayTooltip\([^)]*awakeId/);
  assert.doesNotMatch(main, /remoteOn: (true|state\.awakeId)/);
});
