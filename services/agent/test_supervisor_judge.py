"""Fase 9.1: penilai Claude Code di kontainer dan proxy keluar allowlist. Semua offline (runner Docker palsu)."""

import importlib.util
import json
import os
import socket
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

import secret_store
from store import db
from supervisor import egress, judge_runner as jr

TOKEN = "sk-ant-oat01-TEST-TOKEN-JANGAN-BOCOR"
PROXY = "http://172.20.0.2:3128"


def completed(stdout=b"", returncode=0, stderr=b""):
    return subprocess.CompletedProcess([], returncode, stdout, stderr)


def good_output(verdict="gagal", **extra):
    data = {"is_error": False, "subtype": "success", "terminal_reason": "completed", "total_cost_usd": 0.0123, "structured_output": {"verdict": verdict, "reasons": ["alasan"], "bugs_found": ["bug"]}}
    data.update(extra)
    return json.dumps(data).encode()


class Recorder:
    """Runner palsu: mencatat panggilan dan menjawab sesuai urutan/aturan."""

    def __init__(self, run_result=None, image_ok=True, raises=None):
        self.calls: list[tuple[list[str], dict | None]] = []
        self.run_result = run_result or completed(good_output())
        self.image_ok = image_ok
        self.raises = raises

    def __call__(self, argv, timeout, env=None):
        self.calls.append((list(argv), env))
        if argv[:3] == ["docker", "image", "inspect"]:
            return completed(returncode=0 if self.image_ok else 1)
        if argv[:2] == ["docker", "kill"]:
            return completed()
        if self.raises is not None:
            raise self.raises
        return self.run_result

    def run_calls(self):
        return [argv for argv, _ in self.calls if argv[:2] == ["docker", "run"]]


class Workspace(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.candidate = Path(self.tmp.name) / "kandidat"
        self.candidate.mkdir()
        (self.candidate / "spec.md").write_text("spec")
        (self.candidate / "tool.py").write_text("def f():\n    return 1\n")

    def runner(self, recorder=None, token=TOKEN, **kwargs):
        self.recorder = recorder or Recorder()
        return jr.JudgeRunner(runner=self.recorder, ensure_proxy=lambda: PROXY, token_provider=lambda: token, **kwargs)


class HardeningTests(Workspace):
    def argv(self):
        return jr.build_judge_argv(self.candidate, Path(self.tmp.name), PROXY, "works-judge-x", jr.claude_args())

    def test_default_argv_is_hardened_and_never_carries_the_token(self):
        argv = self.argv()
        self.assertEqual(jr.judge_hardening_problems(argv), [])
        self.assertNotIn(TOKEN, " ".join(argv))
        self.assertIn(jr.TOKEN_ENV, argv)  # hanya nama variabel
        self.assertEqual(argv[argv.index("--network") + 1], egress.INTERNAL_NETWORK)
        self.assertEqual(argv[argv.index("--user") + 1], "1000:1000")
        self.assertTrue(all(argv[i + 1].endswith(":ro") for i, a in enumerate(argv) if a == "-v"))

    def test_claude_flags_are_the_measured_read_only_combination(self):
        args = jr.claude_args()
        self.assertEqual(args[args.index("--tools") + 1], "Read,Grep,Glob")
        self.assertEqual(args[args.index("--allowedTools") + 1], "Read,Grep,Glob")
        for denied in ("Bash", "Edit", "Write", "WebFetch", "WebSearch", "mcp__*"):
            self.assertIn(denied, args[args.index("--disallowedTools") + 1].split(","))
        self.assertEqual(args[args.index("--permission-mode") + 1], "dontAsk")
        self.assertNotIn("--bare", args)  # --bare tidak membaca token langganan
        self.assertNotIn("--max-turns", args)  # tidak ada di v2.1.261
        self.assertEqual(args[args.index("--max-budget-usd") + 1], jr.MAX_BUDGET_USD)
        self.assertEqual(json.loads(args[args.index("--json-schema") + 1]), jr.VERDICT_SCHEMA)

    def test_loosened_argv_is_flagged(self):
        base = self.argv()
        for extra in (["--privileged"], ["-v", "/var/run/docker.sock:/var/run/docker.sock:ro"], ["--net=host"], ["--cap-add", "SYS_ADMIN"], ["--pid=host"], ["--device", "/dev/x"]):
            with self.subTest(extra=extra):
                self.assertTrue(jr.judge_hardening_problems(base[:2] + extra + base[2:]))
        self.assertTrue(jr.judge_hardening_problems([a for a in base if a != "--read-only"]))
        rw = list(base)
        rw[rw.index("-v") + 1] = rw[rw.index("-v") + 1].replace(":ro", ":rw")
        self.assertTrue(jr.judge_hardening_problems(rw))
        wrong_network = list(base)
        wrong_network[wrong_network.index("--network") + 1] = "bridge"
        self.assertTrue(jr.judge_hardening_problems(wrong_network))
        leaked = base[:2] + ["-e", f"{jr.TOKEN_ENV}={TOKEN}"] + base[2:]
        self.assertTrue(jr.judge_hardening_problems(leaked))


class ParseOutputTests(unittest.TestCase):
    def test_valid_verdicts(self):
        for verdict in ("lolos", "gagal", "ragu"):
            result = jr.parse_output(good_output(verdict), 0, 1.5)
            self.assertEqual((result.ok, result.verdict, result.reasons, result.bugs_found), (True, verdict, ["alasan"], ["bug"]))
        self.assertEqual(jr.parse_output(good_output("lolos"), 0).cost_usd, 0.0123)
        self.assertTrue(jr.parse_output(good_output("lolos"), 0).passed)
        self.assertFalse(jr.parse_output(good_output("gagal"), 0).passed)

    def test_everything_imperfect_fails_closed(self):
        cases = {
            "kode keluar 1": (good_output(), 1),
            "is_error": (good_output(is_error=True, result="Not logged in"), 0),
            "terminal_reason lain": (good_output(terminal_reason="budget_exhausted"), 0),
            "galat login (subtype tetap success)": (json.dumps({"is_error": True, "subtype": "success", "terminal_reason": "api_error", "result": "Not logged in"}).encode(), 1),
            "tanpa structured_output": (json.dumps({"is_error": False, "terminal_reason": "completed"}).encode(), 0),
            "vonis di luar enum": (good_output(structured_output={"verdict": "setuju", "reasons": [], "bugs_found": []}), 0),
            "bukan JSON": (b"<html>", 0),
            "kosong": (b"", 0),
            "bukan objek": (b"[1,2]", 0),
        }
        for name, (stdout, code) in cases.items():
            with self.subTest(name=name):
                result = jr.parse_output(stdout, code)
                self.assertEqual((result.ok, result.verdict, result.passed), (False, "ragu", False))
                self.assertTrue(result.error)

    def test_oversized_output_is_treated_as_invalid(self):
        huge = json.dumps({"x": "y" * (jr.MAX_OUTPUT_BYTES + 10)}).encode()
        result = jr.parse_output(huge, 0)
        self.assertEqual((result.ok, result.verdict), (False, "ragu"))

    def test_text_is_bounded(self):
        big = {"verdict": "gagal", "reasons": ["x" * 20_000] * 40, "bugs_found": []}
        result = jr.parse_output(good_output(structured_output=big), 0)
        self.assertLessEqual(len(result.reasons), 20)
        self.assertLessEqual(len(result.reasons[0]), jr.MAX_TEXT_CHARS)


class RunnerTests(Workspace):
    def test_success_runs_one_hardened_container_and_passes_the_token_only_by_environment(self):
        judge = self.runner()
        result = judge.judge(self.candidate, "uji fungsi f")
        self.assertEqual((result.ok, result.verdict), (True, "gagal"))
        runs = self.recorder.run_calls()
        self.assertEqual(len(runs), 1)
        self.assertNotIn(TOKEN, " ".join(runs[0]))
        env = next(env for argv, env in self.recorder.calls if argv[:2] == ["docker", "run"])
        self.assertEqual(env[jr.TOKEN_ENV], TOKEN)

    def test_no_token_means_unavailable_not_a_pass(self):
        for token in (None, ""):
            with self.subTest(token=token), self.assertRaisesRegex(jr.JudgeUnavailable, "Token"):
                self.runner(token=token).judge(self.candidate, "x")
            self.assertEqual(self.recorder.run_calls(), [])

    def test_missing_image_docker_proxy_and_candidate_are_unavailable(self):
        with self.assertRaisesRegex(jr.JudgeUnavailable, "build"):
            self.runner(Recorder(image_ok=False)).judge(self.candidate, "x")
        with self.assertRaisesRegex(jr.JudgeUnavailable, "Docker was not found"):
            self.runner(Recorder(raises=FileNotFoundError())).judge(self.candidate, "x")
        broken = jr.JudgeRunner(runner=Recorder(), ensure_proxy=mock.Mock(side_effect=egress.EgressError("mati")), token_provider=lambda: TOKEN)
        with self.assertRaisesRegex(jr.JudgeUnavailable, "Proxy"):
            broken.judge(self.candidate, "x")
        with self.assertRaisesRegex(jr.JudgeUnavailable, "tidak ada"):
            self.runner().judge(Path(self.tmp.name) / "hilang", "x")
        with mock.patch.object(jr, "MAX_CANDIDATE_BYTES", 3), self.assertRaisesRegex(jr.JudgeUnavailable, "terlalu besar"):
            self.runner().judge(self.candidate, "x")

    def test_timeout_kills_the_container_and_fails_closed(self):
        result = self.runner(Recorder(raises=subprocess.TimeoutExpired("docker", 1)), timeout=1).judge(self.candidate, "x")
        self.assertEqual((result.ok, result.verdict, result.passed), (False, "ragu", False))
        self.assertIn("batas waktu", result.error)
        self.assertTrue(any(argv[:2] == ["docker", "kill"] for argv, _ in self.recorder.calls))

    def test_only_one_judgement_at_a_time(self):
        judge = self.runner()
        entered, release = threading.Event(), threading.Event()

        def slow(argv, timeout, env=None):
            if argv[:2] == ["docker", "run"]:
                entered.set()
                release.wait(5)
            return completed(good_output()) if argv[:2] == ["docker", "run"] else completed()

        judge._runner = slow
        first = threading.Thread(target=lambda: judge.judge(self.candidate, "x"))
        first.start()
        self.assertTrue(entered.wait(5))
        with self.assertRaises(jr.JudgeBusy):
            judge.judge(self.candidate, "y")
        release.set()
        first.join(5)
        self.assertTrue(judge.judge(self.candidate, "z").ok)  # kunci dilepas setelah selesai

    def test_unsafe_argv_is_never_executed(self):
        judge = self.runner()
        with mock.patch.object(jr, "build_judge_argv", return_value=["docker", "run", "--privileged"]):
            with self.assertRaisesRegex(jr.JudgeUnavailable, "tidak aman"):
                judge.judge(self.candidate, "x")
        self.assertEqual(self.recorder.run_calls(), [])

    def test_token_is_a_known_secret_and_resolves_from_the_environment(self):
        self.assertEqual(jr.TOKEN_SECRET, "claude_code_oauth_token")
        self.assertIn(jr.TOKEN_SECRET, secret_store.KNOWN_SECRETS)
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        with mock.patch.dict(os.environ, {jr.TOKEN_ENV: "dari-env"}):
            self.assertEqual(jr.resolve_token(), "dari-env")
            secret_store.put(jr.TOKEN_SECRET, "dari-gui-1234567890")
            self.assertEqual(jr.resolve_token(), "dari-gui-1234567890")  # GUI menang atas lingkungan


class EgressTests(unittest.TestCase):
    class Docker:
        def __init__(self, networks=(), running=False, state=None):
            self.networks, self.running, self.state, self.calls = set(networks), running, state, []

        def __call__(self, argv, timeout):
            self.calls.append(list(argv))
            args = argv[1:]
            if args[:2] == ["network", "ls"]:
                return completed("\n".join(sorted(self.networks)).encode())
            if args[:2] == ["network", "create"]:
                self.networks.add(args[-1])
                return completed()
            if args[0] == "inspect" and any("{{.State.Running}}" in a for a in args):
                if self.state is not None:
                    return completed(self.state.encode())
                return completed((f"true|false|{egress.PROXY_DIR.as_posix()}" if self.running else "").encode(), 0 if self.running else 1)
            if args[0] == "run":
                self.running = True
                return completed(b"abc")
            if args[:2] == ["network", "connect"]:
                return completed()
            if args[0] == "inspect":
                return completed(b"172.20.0.2")
            return completed()

    def test_creates_networks_and_proxy_then_is_idempotent(self):
        docker = self.Docker()
        self.assertEqual(egress.ensure_egress(docker), "http://172.20.0.2:3128")
        internal_create = next(c for c in docker.calls if c[1:3] == ["network", "create"] and egress.INTERNAL_NETWORK in c)
        self.assertIn("--internal", internal_create)  # jaringan internal tanpa rute keluar
        external_create = next(c for c in docker.calls if c[1:3] == ["network", "create"] and egress.EGRESS_NETWORK in c)
        self.assertNotIn("--internal", external_create)
        before = len(docker.calls)
        egress.ensure_egress(docker)
        creates = [c for c in docker.calls[before:] if c[1] in ("network", "run") and c[2:3] in (["create"], [])]
        self.assertEqual([c for c in docker.calls[before:] if c[1] == "run"], [])
        self.assertEqual([c for c in creates if c[1:3] == ["network", "create"]], [])

    def test_a_restart_looping_or_stale_mounted_proxy_is_recreated(self):
        good = f"true|false|{egress.PROXY_DIR.as_posix()}"
        for state in ("true|true|" + egress.PROXY_DIR.as_posix(), "true|false|D:/old/worktree/supervisor/egress", "false|false|" + egress.PROXY_DIR.as_posix()):
            with self.subTest(state=state):
                docker = self.Docker(networks=(egress.INTERNAL_NETWORK, egress.EGRESS_NETWORK), state=state)
                egress.ensure_egress(docker)
                self.assertTrue(any(c[1] == "rm" for c in docker.calls))
                self.assertTrue(any(c[1] == "run" for c in docker.calls))
        healthy = self.Docker(networks=(egress.INTERNAL_NETWORK, egress.EGRESS_NETWORK), state=good)
        egress.ensure_egress(healthy)
        self.assertEqual([c for c in healthy.calls if c[1] in ("rm", "run")], [])

    def test_proxy_container_is_hardened_and_allows_only_the_anthropic_api(self):
        argv = egress.proxy_run_argv()
        for need in ("--read-only", "--cap-drop", "ALL", "no-new-privileges", "--pids-limit", "--memory-swap"):
            self.assertIn(need, argv)
        self.assertEqual(argv[argv.index("--user") + 1], "1000:1000")
        self.assertIn("ALLOW_HOSTS=api.anthropic.com", argv)
        self.assertTrue(any(a.endswith(":/app:ro") for a in argv))
        self.assertNotIn("docker.sock", " ".join(argv))
        self.assertNotIn("--privileged", argv)

    def test_failures_are_reported_as_egress_errors(self):
        with self.assertRaises(egress.EgressError):
            egress.ensure_egress(mock.Mock(side_effect=FileNotFoundError()))
        with self.assertRaises(egress.EgressError):
            egress.ensure_egress(lambda argv, timeout: completed(returncode=1, stderr=b"daemon mati"))


def load_proxy():
    spec = importlib.util.spec_from_file_location("egress_proxy_under_test", egress.PROXY_DIR / "egress_proxy.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ProxyTests(unittest.TestCase):
    def setUp(self):
        self.proxy = load_proxy()
        self.allow = self.proxy.parse_allow("api.anthropic.com")

    def test_parsing_and_allowlist(self):
        p = self.proxy
        self.assertEqual(p.parse_connect("CONNECT api.anthropic.com:443 HTTP/1.1"), ("api.anthropic.com", 443))
        self.assertEqual(p.parse_connect("CONNECT API.Anthropic.com:443 HTTP/1.1"), ("api.anthropic.com", 443))
        for bad in ("GET / HTTP/1.1", "CONNECT x HTTP/1.1", "CONNECT x:abc HTTP/1.1", "CONNECT a:443", ""):
            self.assertIsNone(p.parse_connect(bad), bad)
        self.assertTrue(p.is_allowed(("api.anthropic.com", 443), self.allow))
        for denied in (("example.com", 443), ("api.anthropic.com", 80), ("api.anthropic.com.evil.com", 443), ("evilapi.anthropic.com", 443), None):
            self.assertFalse(p.is_allowed(denied, self.allow), denied)
        self.assertEqual(p.parse_allow(None), frozenset({"api.anthropic.com"}))
        self.assertEqual(p.parse_allow(" A.com , b.com ,"), frozenset({"a.com", "b.com"}))

    def exchange(self, request: bytes) -> bytes:
        client, server_side = socket.socketpair()
        client.settimeout(5)
        thread = threading.Thread(target=self.proxy._handle, args=(server_side, self.allow), daemon=True)
        thread.start()
        client.sendall(request)
        reply = client.recv(200)
        client.close()
        thread.join(5)
        return reply

    def test_denied_targets_get_403_and_nothing_is_dialled(self):
        with mock.patch.object(self.proxy.socket, "create_connection", side_effect=AssertionError("tidak boleh menyambung")):
            for request in (b"CONNECT example.com:443 HTTP/1.1\r\n\r\n", b"CONNECT api.anthropic.com:80 HTTP/1.1\r\n\r\n", b"GET http://example.com/ HTTP/1.1\r\n\r\n"):
                self.assertIn(b"403", self.exchange(request))

    def test_allowed_target_is_tunnelled(self):
        upstream_client, upstream_server = socket.socketpair()
        with mock.patch.object(self.proxy, "resolve_public", return_value="93.184.216.34"), mock.patch.object(self.proxy.socket, "create_connection", return_value=upstream_client) as dial:
            reply = self.exchange(b"CONNECT api.anthropic.com:443 HTTP/1.1\r\n\r\n")
        self.assertIn(b"200", reply)
        dial.assert_called_once()
        self.assertEqual(dial.call_args.args[0], ("93.184.216.34", 443))  # tersambung ke IP hasil resolve, bukan resolve kedua
        upstream_server.close()

    def test_non_public_addresses_are_refused_even_for_an_allowed_host(self):
        p = self.proxy
        for text in ("127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.169.254", "::1", "fe80::1", "0.0.0.0", "::ffff:127.0.0.1", "fd00::1", "not-an-ip"):
            self.assertFalse(p.is_public_address(text), text)
        self.assertTrue(p.is_public_address("93.184.216.34"))
        fake = lambda host, port, **kw: [(2, 1, 6, "", ("93.184.216.34", 443)), (2, 1, 6, "", ("169.254.169.254", 443))]  # noqa: E731
        with mock.patch.object(p.socket, "getaddrinfo", fake):
            self.assertIsNone(p.resolve_public("api.anthropic.com"))  # satu jawaban non-publik cukup untuk menolak
        with mock.patch.object(p.socket, "getaddrinfo", side_effect=OSError("tidak ada")):
            self.assertIsNone(p.resolve_public("api.anthropic.com"))
        with mock.patch.object(p.socket, "create_connection", side_effect=AssertionError("tidak boleh menyambung")), mock.patch.object(p, "resolve_public", return_value=None):
            self.assertIn(b"403", self.exchange(b"CONNECT api.anthropic.com:443 HTTP/1.1\r\n\r\n"))

if __name__ == "__main__":
    unittest.main()
