import assert from "node:assert/strict";
import test from "node:test";
import { AGENTS, AGENT_IDS, buildAgentLaunch, detectAgents, getAgent, resolveExecutable } from "../src/agent-catalog.mjs";

// Flag yang melewati izin/trust/sandbox: TIDAK boleh ada di katalog (KO-2).
const FORBIDDEN = /skip-permissions|yolo|bypass|dangerously|--trust|trust-workspace|auto-approve|full-auto|accept-all|allow-all|no-confirm|sandbox/i;

test("katalog: setiap entri valid, id unik, executable tanpa ekstensi/jalur", () => {
  assert.equal(new Set(AGENT_IDS).size, AGENTS.length);
  for (const agent of AGENTS) {
    assert.match(agent.id, /^[a-z0-9][a-z0-9-]*$/);
    assert.ok(agent.label.length > 0);
    assert.ok(agent.exes.length > 0);
    for (const exe of agent.exes) assert.match(exe, /^[A-Za-z0-9][A-Za-z0-9._-]*$/, `${agent.id}: nama executable aman`);
    for (const arg of [...(agent.args ?? []), ...(agent.resumeArgs ?? [])]) assert.equal(typeof arg, "string");
    assert.ok(agent.hookProvider === undefined || agent.hookProvider === "claude");
  }
});

test("katalog: tidak ada flag lewati-izin/trust di args maupun resumeArgs", () => {
  for (const agent of AGENTS) {
    for (const arg of [...(agent.args ?? []), ...(agent.resumeArgs ?? [])]) assert.doesNotMatch(arg, FORBIDDEN, `${agent.id}: ${arg}`);
  }
});

test("katalog: Claude, Codex, Antigravity lengkap (resume terverifikasi); hanya Claude punya hook", () => {
  assert.deepEqual(getAgent("claude").resumeArgs, ["--continue"]);
  assert.deepEqual(getAgent("codex").resumeArgs, ["resume", "--last"]);
  assert.deepEqual(getAgent("antigravity").exes, ["agy"]);
  assert.deepEqual(getAgent("antigravity").resumeArgs, ["--continue"]);
  assert.equal(getAgent("claude").hookProvider, "claude");
  assert.equal(getAgent("codex").hookProvider, undefined);
});

test("getAgent menolak id tak dikenal dan bukan string", () => {
  for (const bad of ["", "nope", "__proto__", "constructor", "claude ", "CLAUDE", "..\\claude", 1, null, undefined, {}, ["claude"]]) {
    assert.throws(() => getAgent(bad), /agent tidak dikenal/);
  }
});

test("resolveExecutable: hanya PATH absolut, tanpa cwd, ekstensi Windows berurutan, tanpa menjalankan apa pun", () => {
  const seen = [];
  const exists = (file) => (seen.push(file), file === "C:\\bin\\claude.exe" || file === "C:\\bin\\codex.cmd");
  const env = { PATH: ["", ".", "bin", "C:\\bin"].join(";") };
  assert.equal(resolveExecutable(["claude"], { env, platform: "win32", exists }), "C:\\bin\\claude.exe");
  assert.equal(resolveExecutable(["codex"], { env, platform: "win32", exists }), "C:\\bin\\codex.cmd");
  assert.equal(resolveExecutable(["agy"], { env, platform: "win32", exists }), null);
  assert.ok(seen.every((file) => file.startsWith("C:\\bin\\")), "entri PATH kosong/relatif dilewati");
});

test("detectAgents: hanya agent yang berkasnya ada", () => {
  const present = new Set(["C:\\bin\\claude.exe", "C:\\bin\\agy.exe"]);
  const list = detectAgents({ env: { PATH: "C:\\bin" }, platform: "win32", exists: (f) => present.has(f) });
  assert.deepEqual(list.map((item) => item.agent.id), ["claude", "antigravity"]);
});

test("buildAgentLaunch: .exe langsung; resume memakai resumeArgs; tanpa dukungan resume ditolak", () => {
  assert.deepEqual(buildAgentLaunch(getAgent("claude"), "C:\\bin\\claude.exe"), { file: "C:\\bin\\claude.exe", args: [] });
  assert.deepEqual(buildAgentLaunch(getAgent("claude"), "C:\\bin\\claude.exe", { resume: true, extraArgs: ["--settings", "C:\\t\\s.json"] }), {
    file: "C:\\bin\\claude.exe",
    args: ["--continue", "--settings", "C:\\t\\s.json"],
  });
  assert.throws(() => buildAgentLaunch(getAgent("hermes"), "C:\\bin\\hermes.exe", { resume: true }), /resume/);
});

test("buildAgentLaunch: shim .cmd lewat PowerShell dengan kutip tunggal; jalur berbahaya ditolak", () => {
  const ps = "C:\\Windows\\ps.exe";
  const out = buildAgentLaunch(getAgent("codex"), "D:\\O'Brien\\codex.cmd", { resume: true, powershell: ps });
  assert.equal(out.file, ps);
  assert.deepEqual(out.args.slice(0, 3), ["-NoLogo", "-NoProfile", "-Command"]);
  assert.equal(out.args[3], "& 'D:\\O''Brien\\codex.cmd' 'resume' '--last'");
  assert.throws(() => buildAgentLaunch(getAgent("codex"), "D:\\x\"; calc;\\codex.cmd", { powershell: ps }), /jalur agent tidak valid/);
  assert.throws(() => buildAgentLaunch(getAgent("codex"), "D:\\x\ny\\codex.cmd", { powershell: ps }), /jalur agent tidak valid/);
  assert.throws(() => buildAgentLaunch(getAgent("codex"), "D:\\x\\codex.cmd", {}), /PowerShell/);
});
