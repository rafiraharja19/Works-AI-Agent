import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createOsConfirm, interpretConsent } from "../src/browser-import/os-confirm.mjs";
import { detectProfiles, parseProfilesIni, publicProfiles } from "../src/browser-import/profiles.mjs";
import { SnapshotError, classifyCopyError, createProfileSnapshot } from "../src/browser-import/snapshot.mjs";

const SECRET = "ISI-RAHASIA-PROFIL-0123";
const sha = async (path) => createHash("sha256").update(await readFile(path)).digest("hex");

/** Folder tiruan: <root>/home (folder pengguna), <root>/outside (akun lain), <root>/data (WORKS_DATA_DIR). Tidak menyentuh profil nyata. */
async function sandbox() {
  const root = await realpath(await mkdtemp(join(tmpdir(), "works-bi-")));
  const home = join(root, "home");
  const local = join(home, "AppData", "Local");
  const roaming = join(home, "AppData", "Roaming");
  const outside = join(root, "outside");
  const data = join(root, "data");
  for (const dir of [local, roaming, outside, data]) await mkdir(dir, { recursive: true });
  return { root, home, local, roaming, outside, data, env: { LOCALAPPDATA: local, APPDATA: roaming }, cleanup: () => rm(root, { recursive: true, force: true }) };
}
const detect = (sb, extra = {}) => detectProfiles({ env: sb.env, home: sb.home, platform: "win32", ...extra });
const put = async (path, text = SECRET) => {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, text);
};
async function chromium(sb, vendor, names) {
  const root = join(sb.local, ...vendor, "User Data");
  const cache = Object.fromEntries(Object.entries(names).map(([k, name]) => [k, { name }]));
  await put(join(root, "Local State"), JSON.stringify({ profile: { info_cache: cache } }));
  return root;
}
const junction = (target, path) => symlink(target, path, "junction");

test("Chrome + Edge multi-profil: nama, kategori (tanpa cookie), dir tersembunyi di bentuk publik", async () => {
  const sb = await sandbox();
  try {
    const chrome = await chromium(sb, ["Google", "Chrome"], { Default: "Pribadi", "Profile 1": "Kerja", "Profile 2": "Kosong", "../evil": "Jahat" });
    await put(join(chrome, "Default", "Bookmarks"));
    await put(join(chrome, "Default", "History"));
    await put(join(chrome, "Default", "Network", "Cookies")); // tidak pernah ditawarkan (v20)
    await put(join(chrome, "Profile 1", "Bookmarks"));
    await mkdir(join(chrome, "Profile 2"), { recursive: true });
    const edge = await chromium(sb, ["Microsoft", "Edge"], { Default: "Edge utama" });
    await put(join(edge, "Default", "History"));
    const found = await detect(sb);
    assert.deepEqual(found.map((p) => [p.browser, p.name, p.categories]), [
      ["chrome", "Pribadi", ["bookmarks", "history"]],
      ["chrome", "Kerja", ["bookmarks"]],
      ["edge", "Edge utama", ["history"]],
    ]);
    const shown = JSON.stringify(publicProfiles(found));
    assert.ok(!shown.includes(sb.root) && !shown.includes("dir") && !shown.includes("evil"));
    assert.ok(found.every((p) => /^[0-9a-f]{16}$/.test(p.id)));
  } finally {
    await sb.cleanup();
  }
});

test("Firefox: profiles.ini relatif, absolut di folder pengguna diterima, absolut di luar folder pengguna ditolak", async () => {
  const sb = await sandbox();
  try {
    const ff = join(sb.roaming, "Mozilla", "Firefox");
    await put(join(ff, "Profiles", "abc.default-release", "places.sqlite"));
    await put(join(ff, "Profiles", "abc.default-release", "cookies.sqlite"));
    const moved = join(sb.home, "Dokumen", "ffprof");
    await put(join(moved, "places.sqlite"));
    await put(join(sb.outside, "ffprof", "places.sqlite"));
    await put(join(ff, "profiles.ini"), ["[Profile0]", "Name=default-release", "IsRelative=1", "Path=Profiles/abc.default-release", "[Profile1]", "Name=dipindah", "IsRelative=0", `Path=${moved}`, "[Profile2]", "Name=akun-lain", "IsRelative=0", `Path=${join(sb.outside, "ffprof")}`, "[Profile3]", "Name=naik", "IsRelative=1", "Path=../../../../outside/ffprof", "[General]", "StartWithLastProfile=1"].join("\r\n"));
    const found = await detect(sb);
    assert.deepEqual(found.map((p) => [p.name, p.categories]), [["default-release", ["bookmarks", "history", "cookies"]], ["dipindah", ["bookmarks", "history"]]]);
    assert.deepEqual(parseProfilesIni("[Install123]\nDefault=x\n[Profile0]\nName=a\nPath=p\nIsRelative=0").map((p) => [p.name, p.relative]), [["a", false]]);
  } finally {
    await sb.cleanup();
  }
});

test("junction/symlink keluar folder ditolak: profil, akar, dan berkas", async () => {
  const sb = await sandbox();
  try {
    const chrome = await chromium(sb, ["Google", "Chrome"], { Default: "Asli", "Profile 1": "Junction" });
    await put(join(chrome, "Default", "History"));
    await put(join(sb.outside, "Profile1", "Bookmarks"));
    await junction(join(sb.outside, "Profile1"), join(chrome, "Profile 1"));
    // Edge: seluruh `User Data` adalah junction ke akun lain
    await put(join(sb.outside, "EdgeUD", "Default", "History"));
    await mkdir(join(sb.local, "Microsoft", "Edge"), { recursive: true });
    await junction(join(sb.outside, "EdgeUD"), join(sb.local, "Microsoft", "Edge", "User Data"));
    // Firefox: profil relatif berupa junction keluar
    const ff = join(sb.roaming, "Mozilla", "Firefox");
    await put(join(sb.outside, "ffj", "places.sqlite"));
    await mkdir(join(ff, "Profiles"), { recursive: true });
    await junction(join(sb.outside, "ffj"), join(ff, "Profiles", "j"));
    await put(join(ff, "profiles.ini"), "[Profile0]\nName=j\nIsRelative=1\nPath=Profiles/j\n");
    assert.deepEqual((await detect(sb)).map((p) => p.name), ["Asli"]);
    // berkas symlink (butuh hak; lewati bila tidak ada)
    try {
      await put(join(sb.outside, "RealHistory"));
      await symlink(join(sb.outside, "RealHistory"), join(chrome, "Default", "Bookmarks"), "file");
      assert.deepEqual((await detect(sb))[0].categories, ["history"]);
    } catch (error) {
      if (!["EPERM", "EACCES"].includes(error?.code)) throw error;
    }
  } finally {
    await sb.cleanup();
  }
});

test("LOCALAPPDATA/APPDATA di luar folder pengguna (akun lain) dan bukan Windows = kosong", async () => {
  const sb = await sandbox();
  try {
    await put(join(sb.outside, "Google", "Chrome", "User Data", "Default", "History"));
    assert.deepEqual(await detect(sb, { env: { LOCALAPPDATA: sb.outside, APPDATA: "relatif" } }), []);
    const chrome = await chromium(sb, ["Google", "Chrome"], { Default: "A" });
    await put(join(chrome, "Default", "History"));
    assert.equal((await detect(sb)).length, 1);
    assert.deepEqual(await detect(sb, { platform: "linux" }), []);
  } finally {
    await sb.cleanup();
  }
});

const fixture = async (sb, { wal = true } = {}) => {
  const chrome = await chromium(sb, ["Google", "Chrome"], { Default: "Pribadi" });
  const dir = join(chrome, "Default");
  await put(join(dir, "History"), `H:${SECRET}`);
  if (wal) {
    await put(join(dir, "History-wal"), `W:${SECRET}`);
    await put(join(dir, "History-shm"), `S:${SECRET}`);
  }
  await put(join(dir, "Bookmarks"), `{"b":"${SECRET}"}`);
  return dir;
};
const snap = (sb, over = {}) => {
  const audits = [];
  const service = createProfileSnapshot({ dataDir: sb.data, confirmOs: async () => "verified", audit: async (e) => void audits.push(e), detect: () => detect(sb), ...over });
  return { service, audits };
};
const idOf = async (sb) => (await detect(sb))[0].id;
const tmpLeft = async (sb) => readdir(join(sb.data, "browser-import-tmp")).catch(() => []);

test("snapshot menyalin DB + -wal/-shm di bawah dataDir, sumber tak berubah, folder hilang setelah selesai", async () => {
  const sb = await sandbox();
  try {
    const dir = await fixture(sb);
    const before = await Promise.all(["History", "History-wal", "History-shm", "Bookmarks"].map((f) => sha(join(dir, f))));
    const { service, audits } = snap(sb);
    let seen;
    const result = await service.withSnapshot(await idOf(sb), "history", async ({ dir: tmp, files }) => {
      assert.ok(tmp.startsWith(join(sb.data, "browser-import-tmp")));
      assert.deepEqual(Object.keys(files).sort(), ["main", "shm", "wal"]);
      assert.ok(Object.values(files).every((f) => f.startsWith(tmp) && f !== join(dir, f)));
      seen = [await readFile(files.main, "utf8"), await readFile(files.wal, "utf8"), await readFile(files.shm, "utf8")];
      assert.deepEqual(await readdir(tmp), ["History", "History-shm", "History-wal"]); // hanya yang dibutuhkan kategori
      return "ok";
    });
    assert.equal(result, "ok");
    assert.deepEqual(seen, [`H:${SECRET}`, `W:${SECRET}`, `S:${SECRET}`]);
    assert.deepEqual(await tmpLeft(sb), []);
    assert.deepEqual(await Promise.all(["History", "History-wal", "History-shm", "Bookmarks"].map((f) => sha(join(dir, f)))), before);
    assert.deepEqual(await readdir(dir).then((n) => n.sort()), ["Bookmarks", "History", "History-shm", "History-wal"]); // tak ada berkas baru di sumber
    assert.deepEqual(audits, [{ action: "snapshot", browser: "chrome", category: "history", files: 3 }]);
  } finally {
    await sb.cleanup();
  }
});

test("sidecar opsional: tanpa -wal/-shm tetap tersalin satu berkas", async () => {
  const sb = await sandbox();
  try {
    await fixture(sb, { wal: false });
    const { service, audits } = snap(sb);
    await service.withSnapshot(await idOf(sb), "bookmarks", async ({ files }) => assert.deepEqual(Object.keys(files), ["main"]));
    assert.equal(audits[0].files, 1);
  } finally {
    await sb.cleanup();
  }
});

test("folder salinan dihapus di finally bahkan saat fn melempar galat", async () => {
  const sb = await sandbox();
  try {
    await fixture(sb);
    const { service, audits } = snap(sb);
    await assert.rejects(service.withSnapshot(await idOf(sb), "history", async ({ files }) => {
      assert.ok((await readFile(files.main, "utf8")).includes(SECRET));
      throw new Error(`parser gagal ${SECRET}`);
    }), (error) => error instanceof SnapshotError && error.code === "failed" && !String(error.message).includes(SECRET));
    assert.deepEqual(await tmpLeft(sb), []);
    assert.equal(audits[0].action, "failed");
  } finally {
    await sb.cleanup();
  }
});

test("batas ukuran per berkas: terlalu besar ditolak dan tidak ada sisa salinan", async () => {
  const sb = await sandbox();
  try {
    await fixture(sb);
    const { service, audits } = snap(sb, { maxBytes: 8 });
    await assert.rejects(service.withSnapshot(await idOf(sb), "history", async () => assert.fail("tidak boleh dipanggil")), { code: "too-large" });
    assert.deepEqual(await tmpLeft(sb), []);
    assert.equal(audits[0].action, "rejected");
  } finally {
    await sb.cleanup();
  }
});

test("tanpa konfirmasi OS = tanpa baca: tidak ada folder salinan, fn tak dipanggil, audit denied", async () => {
  const sb = await sandbox();
  try {
    await fixture(sb);
    for (const [verdict, code] of [["denied", "os-denied"], ["unavailable", "os-unavailable"], [undefined, "os-denied"], [true, "os-denied"]]) {
      let called = false;
      const { service, audits } = snap(sb, { confirmOs: async () => verdict });
      await assert.rejects(service.withSnapshot(await idOf(sb), "history", async () => void (called = true)), { code });
      assert.equal(called, false);
      await assert.rejects(readdir(join(sb.data, "browser-import-tmp")), { code: "ENOENT" });
      assert.deepEqual(audits, [{ action: "denied", browser: "chrome", category: "history", files: 0 }]);
    }
  } finally {
    await sb.cleanup();
  }
});

test("konfirmasi OS terjadi SEBELUM salinan dibuat", async () => {
  const sb = await sandbox();
  try {
    await fixture(sb);
    let existedAtConfirm = null;
    const { service } = snap(sb, { confirmOs: async () => ((existedAtConfirm = await readdir(sb.data)), "verified") });
    await service.withSnapshot(await idOf(sb), "bookmarks", async () => undefined);
    assert.deepEqual(existedAtConfirm, []);
  } finally {
    await sb.cleanup();
  }
});

test("profil tak dikenal, kategori tak tersedia (cookie Chrome), dan permintaan bersamaan ditolak", async () => {
  const sb = await sandbox();
  try {
    await fixture(sb);
    const { service } = snap(sb);
    await assert.rejects(service.withSnapshot("deadbeefdeadbeef", "history", async () => undefined), { code: "unknown-profile" });
    await assert.rejects(service.withSnapshot("../../etc", "history", async () => undefined), { code: "unknown-profile" });
    await assert.rejects(service.withSnapshot(await idOf(sb), "cookies", async () => undefined), { code: "unavailable-category" });
    await assert.rejects(service.withSnapshot(await idOf(sb), "passwords", async () => undefined), { code: "unavailable-category" });
    let release;
    const gate = new Promise((r) => (release = r));
    const first = service.withSnapshot(await idOf(sb), "history", () => gate);
    await new Promise((r) => setTimeout(r, 50));
    await assert.rejects(service.withSnapshot(await idOf(sb), "history", async () => undefined), { code: "busy" });
    release();
    await first;
    assert.deepEqual(await tmpLeft(sb), []);
  } finally {
    await sb.cleanup();
  }
});

test("profil yang diganti junction setelah deteksi ditolak (unsafe) dan tidak ada salinan", async () => {
  const sb = await sandbox();
  try {
    const dir = await fixture(sb);
    const profiles = await detect(sb);
    await put(join(sb.outside, "Swap", "History"), "AKUN-LAIN");
    await rm(dir, { recursive: true, force: true });
    await junction(join(sb.outside, "Swap"), dir);
    const { service } = snap(sb, { detect: async () => profiles });
    await assert.rejects(service.withSnapshot(profiles[0].id, "history", async () => assert.fail("tidak boleh")), { code: "unsafe" });
    assert.deepEqual(await tmpLeft(sb), []);
  } finally {
    await sb.cleanup();
  }
});

test("sweep membersihkan sisa folder salinan dari sesi yang mati", async () => {
  const sb = await sandbox();
  try {
    const root = join(sb.data, "browser-import-tmp");
    await put(join(root, "sisa-1", "History"));
    await put(join(root, "sisa-2", "places.sqlite"));
    await put(join(sb.data, "works-lain.txt"), "jangan disentuh");
    const { service } = snap(sb);
    assert.equal(await service.sweep(), 2);
    assert.deepEqual(await readdir(root), []);
    assert.equal(await readFile(join(sb.data, "works-lain.txt"), "utf8"), "jangan disentuh");
    assert.equal(await createProfileSnapshot({ dataDir: join(sb.data, "tidak-ada"), confirmOs: async () => "verified" }).sweep(), 0);
  } finally {
    await sb.cleanup();
  }
});

test("audit hanya {action, browser, category, files}: tanpa path, nama profil, atau isi", async () => {
  const sb = await sandbox();
  try {
    await fixture(sb);
    const { service, audits } = snap(sb);
    await service.withSnapshot(await idOf(sb), "history", async () => undefined);
    await assert.rejects(service.withSnapshot(await idOf(sb), "history", async () => { throw new Error("x"); }));
    assert.equal(audits.length, 2);
    for (const entry of audits) {
      assert.deepEqual(Object.keys(entry).sort(), ["action", "browser", "category", "files"]);
      const text = JSON.stringify(entry);
      for (const leak of [sb.root, "Pribadi", SECRET, "User Data", "Default"]) assert.ok(!text.includes(leak));
    }
  } finally {
    await sb.cleanup();
  }
});

test("galat kunci Windows (browser berjalan) = locked dengan pesan jelas; sisanya failed", () => {
  for (const code of ["EBUSY", "EPERM", "EACCES"]) {
    const error = classifyCopyError(Object.assign(new Error("x"), { code }));
    assert.equal(error.code, "locked");
    assert.match(error.message, /browser|tutup/i);
  }
  assert.equal(classifyCopyError(Object.assign(new Error("x"), { code: "EIO" })).code, "failed");
  const own = new SnapshotError("too-large", "m");
  assert.equal(classifyCopyError(own), own);
});

test("interpretConsent: hanya 'Verified' dengan exit 0 yang lolos", () => {
  assert.equal(interpretConsent("Verified\r\n", 0), "verified");
  assert.equal(interpretConsent("Verified", 1), "denied");
  assert.equal(interpretConsent("Canceled", 0), "denied");
  assert.equal(interpretConsent("", 0), "denied");
  assert.equal(interpretConsent("verified", 0), "denied");
  for (const text of ["unavailable", "DeviceNotPresent", "NotConfiguredForUser", "DisabledByPolicy"]) assert.equal(interpretConsent(text, 0), "unavailable");
});

function fakeRun(output, code = 0, { hang = false } = {}) {
  const calls = [];
  const run = (cmd, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.killed = false;
    child.kill = () => void (child.killed = true);
    calls.push({ cmd, args, options, child });
    if (!hang) setImmediate(() => {
      child.stdout.emit("data", output);
      child.emit("close", code);
    });
    return child;
  };
  return { run, calls };
}

test("createOsConfirm: pesan lewat env (bukan skrip), non-Windows/spawn gagal = unavailable, timeout = denied", async () => {
  const ok = fakeRun("Verified\n");
  assert.equal(await createOsConfirm({ platform: "win32", run: ok.run, message: "pesan'; calc" })(), "verified");
  const [{ cmd, args, options }] = ok.calls;
  assert.equal(cmd, "powershell.exe");
  assert.equal(options.env.WORKS_CONSENT_MESSAGE, "pesan'; calc");
  assert.ok(!Buffer.from(args.at(-1), "base64").toString("utf16le").includes("calc"));
  assert.equal(await createOsConfirm({ platform: "linux", run: ok.run })(), "unavailable");
  assert.equal(await createOsConfirm({ platform: "win32", run: () => { throw new Error("ENOENT"); } })(), "unavailable");
  assert.equal(await createOsConfirm({ platform: "win32", run: fakeRun("Canceled").run })(), "denied");
  const hung = fakeRun("", 0, { hang: true });
  assert.equal(await createOsConfirm({ platform: "win32", run: hung.run, timeoutMs: 20 })(), "denied");
  assert.equal(hung.calls[0].child.killed, true);
});

test("modul tidak menulis ke sumber: tidak ada API tulis/hapus pada jalur profil (tes statis)", async () => {
  const src = await Promise.all(["profiles", "snapshot", "os-confirm"].map((n) => readFile(new URL(`../src/browser-import/${n}.mjs`, import.meta.url), "utf8")));
  const text = src.join("\n");
  assert.ok(!/fromPartition|safeStorage|\bchild_process\b.*kill\(\s*pid|taskkill/.test(text));
  assert.ok(!/(writeFile|appendFile|truncate|unlink|rename|chmod)\b/.test(src[0]), "profiles.mjs hanya membaca");
  assert.ok(!/flags:\s*"(w|a|r\+)/.test(src[1].replace(/createReadStream[^\n]*"r"[^\n]*createWriteStream\(dest[^\n]*/, "")), "sumber hanya dibuka 'r'");
});

// --- 34.14b revisi: fallback kredensial Windows -----------------------------------------------------------------
const CANARY = "hunter2-S3CR3T";
const scriptOf = (call) => Buffer.from(call.args.at(-1), "base64").toString("utf16le");
/** Spawn tiruan berurutan: tiap panggilan mengembalikan {out, code} atau "error"/"hang" berikutnya. */
function sequenceRun(...steps) {
  const calls = [];
  const run = (cmd, args, options) => {
    const step = steps[calls.length] ?? { out: "", code: 1 };
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.kill = () => void (child.killed = true);
    calls.push({ cmd, args, options, child, kind: null });
    if (step === "error") setImmediate(() => child.emit("error", new Error("spawn")));
    else if (step !== "hang") setImmediate(() => {
      child.stdout.emit("data", step.out);
      child.emit("close", step.code ?? 0);
    });
    return child;
  };
  return { run, calls };
}
const kindOf = (call) => (scriptOf(call).includes("UserConsentVerifier") ? "hello" : scriptOf(call).includes("CredUIPromptForWindowsCredentials") ? "cred" : "?");

test("urutan: Hello tersedia = satu spawn, tanpa dialog kredensial; Hello batal = denied tanpa fallback", async () => {
  const hello = sequenceRun({ out: "Verified\n" });
  assert.equal(await createOsConfirm({ platform: "win32", run: hello.run })(), "verified");
  assert.deepEqual(hello.calls.map(kindOf), ["hello"]);
  const cancelled = sequenceRun({ out: "Canceled\n" });
  assert.equal(await createOsConfirm({ platform: "win32", run: cancelled.run })(), "denied");
  assert.deepEqual(cancelled.calls.map(kindOf), ["hello"]);
});

test("urutan: Hello tidak tersedia (unavailable/NotConfiguredForUser/DisabledByPolicy/DeviceNotPresent) -> fallback kredensial: verified/denied/batal/galat/timeout", async () => {
  for (const reason of ["unavailable", "NotConfiguredForUser", "DisabledByPolicy", "DeviceNotPresent"]) {
    const seq = sequenceRun({ out: `${reason}\n` }, { out: "Verified\n" });
    assert.equal(await createOsConfirm({ platform: "win32", run: seq.run })(), "verified", reason);
    assert.deepEqual(seq.calls.map(kindOf), ["hello", "cred"]);
  }
  const cases = [
    [{ out: "Denied\n" }, "denied"], // salah / batal (skrip memetakan ke Denied)
    [{ out: "Verified\n", code: 1 }, "denied"], // exit non-nol
    [{ out: "" , code: 1 }, "denied"], // galat skrip
    [{ out: "verified\n" }, "denied"], // bukan token persis
    [{ out: `Verified ${CANARY}\n` }, "denied"], // keluaran tak terduga tidak lolos
    ["error", "unavailable"],
  ];
  for (const [step, expected] of cases) {
    const seq = sequenceRun({ out: "unavailable\n" }, step);
    assert.equal(await createOsConfirm({ platform: "win32", run: seq.run })(), expected);
  }
  const hung = sequenceRun({ out: "unavailable\n" }, "hang");
  assert.equal(await createOsConfirm({ platform: "win32", run: hung.run, timeoutMs: 20 })(), "denied");
  assert.equal(hung.calls[1].child.killed, true);
});

test("kata sandi tidak pernah di argv/env/stdout/log/audit: skrip statis + hasil hanya enum", async () => {
  const seq = sequenceRun({ out: "unavailable\n" }, { out: `Verified\nIGNORED ${CANARY}` });
  const verdict = await createOsConfirm({ platform: "win32", run: seq.run })();
  assert.equal(verdict, "denied"); // baris terakhir bukan "Verified": keluaran liar ditolak, nilainya tidak diteruskan
  for (const call of seq.calls) {
    assert.ok(!JSON.stringify(call.args).includes(CANARY));
    assert.deepEqual(Object.keys(call.options.env).filter((k) => k.startsWith("WORKS_") && !(k in process.env)).sort(), ["WORKS_CONSENT_CAPTION", "WORKS_CONSENT_MESSAGE"]);
    assert.ok(!Object.values(call.options.env).some((v) => String(v).includes(CANARY)));
    assert.deepEqual(call.options.stdio, ["ignore", "pipe", "ignore"]); // stdin tertutup, stderr dibuang
  }
  const cred = scriptOf(seq.calls[1]);
  // Satu-satunya yang ditulis ke stdout: hasil Run() (literal "Verified"/"Denied"); kata sandi hanya di buffer native, dinolkan, tanpa string/SecureString/berkas.
  assert.deepEqual(cred.match(/Write-(Output|Host)[^\n]*/g), ["Write-Output ([WorksCred]::Run($env:WORKS_CONSENT_CAPTION, $env:WORKS_CONSENT_MESSAGE))"]);
  assert.ok(!/ConvertTo-SecureString|Out-File|Set-Content|Add-Content|\[Console\]|Write-Host|Write-Error|Marshal\.PtrToStringUni\(pass/.test(cred));
  assert.match(cred, /Zero\(pass, PassChars \* 2\)/);
  assert.ok(cred.includes("0x20 | 0x200"), "dialog hanya untuk akun yang sedang login");
  assert.ok(/LogonUserW\(meUser, meDomain, pass/.test(cred), "verifikasi memakai identitas sendiri, bukan nama yang diketik");
  // Audit/log di jalur snapshot: tidak ada kata sandi karena confirmOs hanya mengembalikan enum.
  const audits = [];
  const logs = [];
  const svc = createProfileSnapshot({ dataDir: tmpdir(), confirmOs: async () => verdict, audit: async (e) => void audits.push(e), log: (l) => logs.push(l), detect: async () => [{ id: "p1", browser: "firefox", name: "n", categories: ["bookmarks"], dir: tmpdir() }] });
  await assert.rejects(svc.withSnapshot("p1", "bookmarks", async () => 1), { code: "os-denied" });
  assert.ok(!JSON.stringify([audits, logs]).includes(CANARY));
});

test("teks dialog dalam bahasa Inggris sesuai X-04 (Works, tanpa '...')", async () => {
  const { CONSENT_MESSAGE, CONSENT_CAPTION } = await import("../src/browser-import/os-confirm.mjs");
  assert.equal(CONSENT_MESSAGE, "Works wants to read data from your browser profile.");
  for (const text of [CONSENT_MESSAGE, CONSENT_CAPTION]) assert.ok(!/\.\.\.|agent|assistant/i.test(text));
});
