import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { findLmStudioExe, openFileInRoots, openLmStudio } from "../src/path-ipc.mjs";

const setup = () => {
  const root = mkdtempSync(join(tmpdir(), "works-open-"));
  const outside = mkdtempSync(join(tmpdir(), "works-out-"));
  const calls = [];
  return { root, outside, calls, deps: { shell: { openPath: async (p) => (calls.push(p), "") } } };
};

test("L5.7: berkas di dalam root dibuka; di luar root, jenis berbahaya, relatif, tak ada ditolak", async () => {
  const { root, outside, calls, deps } = setup();
  mkdirSync(join(root, "sub"));
  const ok = join(root, "sub", "laporan.MD");
  writeFileSync(ok, "x");
  writeFileSync(join(outside, "rahasia.txt"), "x");
  writeFileSync(join(root, "run.exe"), "x");
  writeFileSync(join(root, "a.ps1"), "x");
  assert.equal(await openFileInRoots(deps, ok, [root]), "");
  assert.equal(calls.length, 1);
  assert.throws(() => openFileInRoots(deps, join(outside, "rahasia.txt"), [root]), /di luar/);
  assert.throws(() => openFileInRoots(deps, join(root, "run.exe"), [root]), /jenis/);
  assert.throws(() => openFileInRoots(deps, join(root, "a.ps1"), [root]), /jenis/);
  assert.throws(() => openFileInRoots(deps, "laporan.md", [root]), /absolut/);
  assert.throws(() => openFileInRoots(deps, join(root, "nope.md"), [root]), /tidak ada/);
  assert.throws(() => openFileInRoots(deps, join(root, "..", basename(outside), "rahasia.txt"), [root]), /di luar/);
  assert.throws(() => openFileInRoots(deps, ok, []), /di luar/);
  assert.throws(() => openFileInRoots(deps, ok, ["relatif", join(root, "nope")]), /di luar/);
  assert.equal(calls.length, 1);
  // root kedua (folder izin) cukup
  assert.equal(await openFileInRoots(deps, join(outside, "rahasia.txt"), [root, outside]), "");
});

test("L5.7: symlink keluar root ditolak (bila OS mengizinkan membuat symlink)", () => {
  const { root, outside, deps } = setup();
  writeFileSync(join(outside, "x.txt"), "x");
  try {
    symlinkSync(join(outside, "x.txt"), join(root, "link.txt"));
  } catch {
    return; // tanpa hak symlink (Windows biasa): lewati
  }
  assert.throws(() => openFileInRoots(deps, join(root, "link.txt"), [root]), /di luar/);
});

test("25.8 (KL-4): openLmStudio membuka jalur yang dipin dan mengabaikan argumen tambahan", async () => {
  const localAppData = mkdtempSync(join(tmpdir(), "works-lms-"));
  const dir = join(localAppData, "Programs", "LM Studio");
  mkdirSync(dir, { recursive: true });
  const exe = join(dir, "LM Studio.exe");
  writeFileSync(exe, "stub");

  const calls = [];
  const deps = {
    platform: "win32",
    env: { LOCALAPPDATA: localAppData },
    shell: { openPath: async (p) => (calls.push(p), "") },
  };
  assert.equal(findLmStudioExe({ LOCALAPPDATA: localAppData }), exe);
  // Simulasikan argumen asing dari renderer yang diteruskan; harus diabaikan sepenuhnya.
  const res = await openLmStudio(deps, "C:\\Windows\\System32\\calc.exe");
  assert.deepEqual(res, { ok: true });
  assert.deepEqual(calls, [exe]);

  // Bila tidak terpasang: tidak memanggil shell.openPath
  const emptyLocal = mkdtempSync(join(tmpdir(), "works-lms-empty-"));
  const resMissing = await openLmStudio({ ...deps, env: { LOCALAPPDATA: emptyLocal } });
  assert.deepEqual(resMissing, { ok: false, code: "not_installed" });
  assert.equal(calls.length, 1);

  // LOCALAPPDATA UNC atau relatif ditolak
  assert.equal(findLmStudioExe({ LOCALAPPDATA: "\\\\evil\\share" }), null);
  assert.equal(findLmStudioExe({ LOCALAPPDATA: "relative\\dir" }), null);
  assert.deepEqual(await openLmStudio({ ...deps, platform: "linux" }), { ok: false, code: "unsupported" });
});
