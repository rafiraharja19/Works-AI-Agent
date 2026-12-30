"""Katalog dan unduh model Ollama (25.5): pemuat katalog, gabungan dengan model terpasang, unduhan lewat Ollama palsu di loopback."""

import copy
import json
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import local_models as lm
import local_runtime
import main
from store import db

LLAMA = "llama3.2:1b"
CLOUD = "gpt-oss:20b-cloud"
BIG_DISK = 10**13


def frame(**fields) -> bytes:
    return (json.dumps(fields) + "\n").encode()


def layer(digest: str, total: int, completed: int) -> bytes:
    return frame(status=f"pulling {digest[:12]}", digest=digest, total=total, completed=completed)


class FakeOllama:
    """Ollama palsu di 127.0.0.1:<port acak>. `script` dimainkan oleh `/api/pull`: bytes = tulis satu baris, Event = tunggu, "drop" = putus sambungan."""

    def __init__(self):
        self.tags: object = {"models": []}
        self.tags_raw: bytes | None = None
        self.tags_status = 200
        self.me_status = 200
        self.pull_status = 200
        self.script: list = []
        self.requests: list[tuple[str, str]] = []
        self.pull_bodies: list = []
        self.gates: list[threading.Event] = []
        self.header_gate: threading.Event | None = None  # bila ada, `/api/pull` menahan header respons sampai dibuka
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def _read(self) -> bytes:
                return self.rfile.read(int(self.headers.get("Content-Length") or 0))

            def _reply(self, status: int, data: bytes) -> None:
                self.send_response(status)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):
                fake.requests.append(("GET", self.path))
                if self.path == "/api/tags":
                    self._reply(fake.tags_status, fake.tags_raw if fake.tags_raw is not None else json.dumps(fake.tags).encode())
                else:
                    self._reply(404, b"{}")

            def do_POST(self):
                body = self._read()
                fake.requests.append(("POST", self.path))
                if self.path == "/api/me":
                    self._reply(fake.me_status, b"{}")
                elif self.path == "/api/pull":
                    fake.pull_bodies.append(json.loads(body))
                    if fake.pull_status != 200:
                        self._reply(fake.pull_status, b'{"error": "nope"}')
                        return
                    if fake.header_gate is not None:
                        fake.header_gate.wait(15)
                    self.send_response(200)
                    self.send_header("Content-Type", "application/x-ndjson")
                    self.end_headers()
                    try:
                        for item in list(fake.script):
                            if isinstance(item, threading.Event):
                                item.wait(15)
                            elif item == "drop":
                                return
                            else:
                                self.wfile.write(item)
                                self.wfile.flush()
                    except OSError:
                        pass
                else:
                    self._reply(404, b"{}")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def gate(self) -> threading.Event:
        event = threading.Event()
        self.gates.append(event)
        return event

    def stop(self) -> None:
        for event in self.gates:
            event.set()
        self.server.shutdown()
        self.server.server_close()


def ollama_down():
    """Ollama mati: koneksi ditolak seketika. Port tertutup sungguhan membuat Windows mengulang ~2 d."""
    return mock.patch.object(lm.http.client.HTTPConnection, "connect", side_effect=ConnectionRefusedError)


def parse_sse(text: str) -> list[tuple[str, dict]]:
    events = []
    for block in text.split("\n\n"):
        lines = block.strip().splitlines()
        if len(lines) == 2 and lines[0].startswith("event: ") and lines[1].startswith("data: "):
            events.append((lines[0][7:], json.loads(lines[1][6:])))
    return events


class Base(unittest.TestCase):
    def setUp(self):
        self.fake = FakeOllama()
        self.addCleanup(self.fake.stop)
        lm._job = None
        self.addCleanup(self._end_job)
        for name, value in (("PORT", self.fake.port), ("PROGRESS_INTERVAL", 0.0), ("READ_TIMEOUT", 5.0), ("KEEPALIVE_SECONDS", 2.0), ("CANCEL_WAIT_SECONDS", 5.0), ("POLL_SECONDS", 0.05)):
            patcher = mock.patch.object(lm, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.disk = mock.patch.object(lm, "disk_free_bytes", return_value=BIG_DISK)
        self.disk.start()
        self.addCleanup(self.disk.stop)
        self.audited: list[tuple] = []

    def _end_job(self):
        lm.cancel()
        lm._job = None

    def audit(self, event, job):
        self.audited.append((event, job.ref, job.code, job.error_text))

    def drain(self, job, react=None) -> list[tuple[str, dict]]:
        """Semua peristiwa SSE sampai aliran selesai; `react(kind, data)` boleh membuka gerbang atau membatalkan."""
        out, deadline = [], time.monotonic() + 30
        for chunk in lm.stream(job):
            self.assertLess(time.monotonic(), deadline, "stream did not end")
            if chunk.startswith(":"):
                continue
            (kind, data), = parse_sse(chunk)
            out.append((kind, data))
            if react:
                react(kind, data)
        return out

    def pull(self, model=LLAMA, **kwargs):
        return lm.begin_pull(model, self.audit, **kwargs)


def entry(**override):
    base = copy.deepcopy(next(item for item in lm.load() if lm.ref_of(item) == LLAMA))
    base.update(override)
    return base


def cloud_entry(**override):
    base = copy.deepcopy(next(item for item in lm.load() if lm.ref_of(item) == CLOUD))
    base.update(override)
    return base


class CatalogTests(unittest.TestCase):
    def test_shipped_catalog_loads_and_is_consistent(self):
        catalog = lm.load()
        refs = [lm.ref_of(item) for item in catalog]
        self.assertGreaterEqual(len(catalog), 8)
        self.assertEqual(len(refs), len(set(refs)))
        self.assertIn(LLAMA, refs)
        for item in catalog:
            self.assertEqual(item["runs_on"] == "cloud", item["tag"].endswith("-cloud"), item["name"])
            self.assertEqual(item["group"] == "Cloud", item["runs_on"] == "cloud", item["name"])
            self.assertEqual(item["size_bytes"] is None, item["runs_on"] == "cloud", item["name"])
            self.assertEqual(item["min_ram_gb"] is None, item["runs_on"] == "cloud", item["name"])
            self.assertTrue(item["source_url"].startswith("https://ollama.com/library/"), item["name"])
            self.assertEqual(item["verified_at"], "2026-11-26", item["name"])

    def test_each_rule_rejects_a_bad_entry(self):
        bad = {
            "duplicate": [entry(), entry()],
            "missing field": [{k: v for k, v in entry().items() if k != "license"}],
            "extra field": [entry(download_url="http://evil")],
            "empty family": [entry(family="  ")],
            "empty license": [entry(license="")],
            "size below 10 MB": [entry(size_bytes=5_000_000)],
            "size above 1 TB": [entry(size_bytes=2_000_000_000_000)],
            "size is a bool": [entry(size_bytes=True)],
            "size is text": [entry(size_bytes="1300000000")],
            "local without quant": [entry(quant=None)],
            "local without ram": [entry(min_ram_gb=None)],
            "ram zero": [entry(min_ram_gb=0)],
            "params zero": [entry(params=0)],
            "context tiny": [entry(context_tokens=10)],
            "capabilities missing key": [entry(capabilities={"tools": True})],
            "capabilities not bool": [entry(capabilities={"tools": 1, "vision": False, "thinking": False, "embedding": False})],
            "runs_on unknown": [entry(runs_on="edge")],
            "local with -cloud tag": [entry(tag="1b-cloud")],
            "cloud without -cloud tag": [cloud_entry(tag="20b")],
            "cloud with size": [cloud_entry(size_bytes=14_000_000_000)],
            "cloud with ram": [cloud_entry(min_ram_gb=16)],
            "cloud group on local": [entry(group="Cloud")],
            "local group on cloud": [cloud_entry(group="General")],
            "unknown group": [entry(group="Misc")],
            "name with slash": [entry(name="evil/llama")],
            "name uppercase": [entry(name="Llama3.2")],
            "name with space": [entry(name="llama 3")],
            "name path traversal": [entry(name="..")],
            "tag with colon": [entry(tag="1b:latest")],
            "tag empty": [entry(tag="")],
            "http source": [entry(source_url="http://ollama.com/library/llama3.2:1b")],
            "other host": [entry(source_url="https://evil.example/library/llama3.2:1b")],
            "userinfo in url": [entry(source_url="https://user@ollama.com/library/llama3.2:1b")],
            "not a library page": [entry(source_url="https://ollama.com/search")],
            "bad date": [entry(verified_at="26-11-2026")],
            "no date": [entry(verified_at=None)],
            "entry is not an object": ["llama3.2:1b"],
        }
        for label, models in bad.items():
            with self.subTest(label):
                with self.assertRaises(lm.CatalogError):
                    lm.parse({"version": 1, "models": models})

    def test_bad_document_shapes_are_rejected(self):
        for document in (None, [], {"models": []}, {"version": 2, "models": []}, {"version": 1}, {"version": 1, "models": {}}):
            with self.subTest(document):
                with self.assertRaises(lm.CatalogError):
                    lm.parse(document)

    def test_unreadable_or_corrupt_file_is_a_catalog_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            missing = Path(tmp) / "none.json"
            corrupt = Path(tmp) / "corrupt.json"
            corrupt.write_text("{not json", encoding="utf-8")
            for path in (missing, corrupt):
                with self.assertRaises(lm.CatalogError):
                    lm.load(path)

    def test_find_accepts_only_the_exact_catalog_ref(self):
        self.assertEqual(lm.ref_of(lm.find(LLAMA)), LLAMA)
        for name in ("llama3.2", "llama3.2:latest", "llama3.2:1B", "LLAMA3.2:1b", " llama3.2:1b", "llama3.2:1b\n", "evil:1b", "../../etc/passwd", "http://evil/x:1", "", None, 5, [LLAMA], {"name": LLAMA}):
            with self.subTest(name):
                with self.assertRaises(lm.NotInCatalog):
                    lm.find(name)

    def test_required_bytes_adds_the_larger_of_10_percent_and_256_mib(self):
        self.assertEqual(lm.required_bytes({"size_bytes": 1_000_000_000}), 1_000_000_000 + 256 * 1024 * 1024)
        self.assertEqual(lm.required_bytes({"size_bytes": 14_000_000_000}), 15_400_000_000)

    def test_loopback_host_and_port_match_the_ollama_preset(self):
        self.assertEqual(lm.HOST, "127.0.0.1")
        self.assertEqual((lm.HOST, lm.PORT), (local_runtime.HOST, local_runtime.RUNTIMES["ollama"].port))


class DiskTests(unittest.TestCase):
    def test_measures_the_nearest_existing_folder_of_ollama_models(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict("os.environ", {"OLLAMA_MODELS": str(Path(tmp) / "not" / "yet" / "there")}), mock.patch.object(lm.shutil, "disk_usage") as usage:
            usage.return_value = mock.Mock(free=1234)
            self.assertEqual(lm.disk_free_bytes(), 1234)
            usage.assert_called_once_with(Path(tmp))

    def test_relative_ollama_models_is_ignored_for_the_default_folder(self):
        with mock.patch.dict("os.environ", {"OLLAMA_MODELS": "relative/dir"}):
            self.assertEqual(lm.models_dir(), Path.home() / ".ollama" / "models")
        with mock.patch.dict("os.environ", {"OLLAMA_MODELS": ""}):
            self.assertEqual(lm.models_dir(), Path.home() / ".ollama" / "models")

    def test_unreadable_volume_is_none_and_does_not_block(self):
        with mock.patch.object(lm.shutil, "disk_usage", side_effect=OSError):
            self.assertIsNone(lm.disk_free_bytes())


class InstalledTests(Base):
    def test_merges_installed_models_and_lists_the_rest_separately(self):
        self.fake.tags = {"models": [{"name": LLAMA, "size": 1_300_000_000}, {"name": "mystery:7b", "size": 5}, {"name": 7}, "junk"]}
        result = lm.list_models()
        self.assertTrue(result["ollama_reachable"])
        by_ref = {item["ref"]: item for item in result["models"]}
        self.assertEqual((by_ref[LLAMA]["installed"], by_ref[LLAMA]["installed_size_bytes"]), (True, 1_300_000_000))
        self.assertFalse(by_ref["qwen3:8b"]["installed"])
        self.assertEqual(len(result["models"]), len(lm.load()))
        self.assertEqual(result["other_installed"], [{"name": "mystery:7b", "size_bytes": 5}])
        self.assertEqual(result["disk_free_bytes"], BIG_DISK)
        self.assertIsNone(result["pull"])
        self.assertNotIn(str(Path.home()), str(result))

    def test_ollama_down_lists_the_catalog_as_not_installed(self):
        with ollama_down():
            result = lm.list_models()
        self.assertFalse(result["ollama_reachable"])
        self.assertFalse(any(item["installed"] for item in result["models"]))
        self.assertEqual(result["other_installed"], [])

    def test_bad_tags_answers_count_as_unreachable(self):
        cases = {"corrupt": (200, b"not json"), "server error": (500, b'{"models": []}'), "not a list": (200, b'{"models": {}}'), "not an object": (200, b"[]")}
        for label, (status, raw) in cases.items():
            with self.subTest(label):
                self.fake.tags_status, self.fake.tags_raw = status, raw
                self.assertIsNone(lm.installed_models())

    def test_oversized_tags_answer_is_refused(self):
        self.fake.tags = {"models": [{"name": f"m{i}:1", "size": 1} for i in range(200)]}
        with mock.patch.object(lm, "MAX_TAGS_BYTES", 100):
            self.assertIsNone(lm.installed_models())

    def test_installed_list_is_capped(self):
        self.fake.tags = {"models": [{"name": f"m{i}:1", "size": 1} for i in range(20)]}
        with mock.patch.object(lm, "MAX_INSTALLED", 5):
            self.assertEqual(len(lm.installed_models()), 5)


class PullTests(Base):
    def test_staged_progress_then_completion(self):
        g1, g2 = self.fake.gate(), self.fake.gate()
        digest = "sha256:" + "a" * 64
        self.fake.script = [frame(status="pulling manifest"), layer(digest, 100, 10), g1, layer(digest, 100, 60), g2, layer(digest, 100, 100), frame(status="verifying sha256 digest"), frame(status="writing manifest"), frame(status="success")]
        job = self.pull()

        def react(kind, data):
            if kind == "progress" and data["completed"] == 10:
                g1.set()
            if kind == "progress" and data["completed"] == 60:
                g2.set()

        events = self.drain(job, react)
        pulling = [(d["completed"], d["total"]) for k, d in events if k == "progress" and d["status"] == "pulling"]
        self.assertEqual(pulling, [(10, 100), (60, 100), (100, 100)])
        self.assertEqual([d["status"] for k, d in events if k == "progress"][0], "pulling manifest")
        kind, last = events[-1]
        self.assertEqual((kind, last["state"], last["status"], last["completed"], last["total"], last["model"]), ("done", "done", "success", 100, 100, LLAMA))
        self.assertEqual(self.fake.pull_bodies, [{"model": LLAMA, "stream": True}])
        self.assertEqual([item[0] for item in self.audited], ["started", "completed"])
        self.assertEqual(lm.snapshot()["state"], "done")

    def test_layers_are_summed(self):
        a, b = "sha256:" + "a" * 64, "sha256:" + "b" * 64
        self.fake.script = [layer(a, 100, 100), layer(b, 300, 0), layer(b, 300, 150), layer(b, 300, 999), frame(status="success")]
        events = self.drain(self.pull())
        pairs = [(d["completed"], d["total"]) for k, d in events if k == "progress"]
        self.assertIn((250, 400), pairs)
        self.assertIn((400, 400), pairs)  # `completed` di atas `total` dipotong ke `total`
        self.assertEqual(events[-1][0], "done")

    def test_unknown_status_texts_are_normalised(self):
        self.fake.script = [frame(status="pulling 1a2b3c4d5e6f"), frame(status="<script>alert(1)</script>"), frame(status="removing any unused layers"), frame(status="success")]
        statuses = [d["status"] for k, d in self.drain(self.pull()) if k == "progress"]
        self.assertEqual(statuses[:3], ["pulling", "working", "removing any unused layers"])

    def test_progress_events_are_throttled_but_status_changes_always_pass(self):
        digest = "sha256:" + "c" * 64
        self.fake.script = [layer(digest, 1000, i) for i in range(1, 51)] + [frame(status="success")]
        with mock.patch.object(lm, "PROGRESS_INTERVAL", 3600.0):
            events = self.drain(self.pull())
        progress = [item for item in events if item[0] == "progress"]
        self.assertLessEqual(len(progress), 3)
        self.assertEqual(events[-1][0], "done")

    def test_cancel_stops_the_download_and_frees_the_slot(self):
        digest = "sha256:" + "d" * 64
        self.fake.script = [layer(digest, 100, 10), self.fake.gate()]
        job = self.pull()
        cancelled = []

        def react(kind, data):
            if kind == "progress" and data["completed"] == 10 and not cancelled:
                cancelled.append(lm.cancel())

        events = self.drain(job, react)
        self.assertIs(cancelled[0], job)
        self.assertEqual(events[-1][0], "cancelled")
        self.assertEqual(events[-1][1]["state"], "cancelled")
        self.assertEqual([item[0] for item in self.audited], ["started", "cancelled"])
        self.assertIsNone(lm.cancel())
        self.fake.script = [frame(status="success")]
        self.assertEqual(self.drain(self.pull())[-1][0], "done")

    def test_ollama_dying_midway_is_a_failure_with_an_audit_row(self):
        digest = "sha256:" + "e" * 64
        self.fake.script = [layer(digest, 100, 30), "drop"]
        events = self.drain(self.pull())
        kind, last = events[-1]
        self.assertEqual((kind, last["state"], last["code"]), ("error", "failed", "ollama_unreachable"))
        self.assertEqual(self.audited[-1], ("failed", LLAMA, "ollama_unreachable", None))
        self.fake.script = [frame(status="success")]
        self.assertEqual(self.drain(self.pull())[-1][0], "done")  # slot is free again

    def test_silence_longer_than_the_read_timeout_counts_as_dead(self):
        self.fake.script = [self.fake.gate()]
        with mock.patch.object(lm, "READ_TIMEOUT", 0.5):
            events = self.drain(self.pull())
        self.assertEqual((events[-1][0], events[-1][1]["code"]), ("error", "ollama_unreachable"))

    def test_ollama_that_never_answers_is_unreachable_after_the_start_timeout(self):
        self.fake.header_gate = self.fake.gate()
        started = time.monotonic()
        with mock.patch.object(lm, "START_TIMEOUT", 0.5):
            with self.assertRaises(lm.PullError) as caught:
                self.pull()
        self.assertEqual(caught.exception.code, "ollama_unreachable")
        self.assertLess(time.monotonic() - started, 5)
        self.assertEqual((self.audited[-1][0], self.audited[-1][2]), ("failed", "ollama_unreachable"))
        self.assertIsNone(lm.snapshot())

    def test_cancel_while_connecting_is_a_cancellation_and_frees_the_slot(self):
        self.fake.header_gate = self.fake.gate()
        outcome = []

        def start():
            try:
                self.pull()
            except lm.PullError as exc:
                outcome.append(exc.code)

        thread = threading.Thread(target=start)
        thread.start()
        deadline = time.monotonic() + 10
        while not self.fake.pull_bodies and time.monotonic() < deadline:
            time.sleep(0.02)
        job = lm.cancel()
        thread.join(10)
        self.assertEqual(outcome, ["cancelled"])
        self.assertEqual((job.state, job.finished.is_set()), ("cancelled", True))
        self.assertEqual([item[0] for item in self.audited], ["cancelled"])
        self.assertIsNone(lm.snapshot())
        self.fake.header_gate = None
        self.fake.script = [frame(status="success")]
        self.assertEqual(self.drain(self.pull())[-1][0], "done")

    def test_corrupt_responses_fail_as_invalid_response(self):
        digest = "sha256:" + "f" * 64
        cases = {
            "not json": [b"this is not json\n"],
            "json but not an object": [b"[1, 2]\n"],
            "no status": [frame(foo=1)],
            "status not text": [frame(status=5)],
            "negative total": [frame(status="pulling x", digest=digest, total=-1, completed=0)],
            "total is text": [frame(status="pulling x", digest=digest, total="100", completed=0)],
            "completed is text": [frame(status="pulling x", digest=digest, total=100, completed="1")],
            "layer without digest": [frame(status="pulling x", total=100, completed=1)],
            "absurd total": [frame(status="pulling x", digest=digest, total=2**60, completed=0)],
            "line too long": [b"x" * (lm.MAX_LINE + 10) + b"\n"],
        }
        for label, script in cases.items():
            with self.subTest(label):
                self.fake.script = script
                events = self.drain(self.pull())
                self.assertEqual((events[-1][0], events[-1][1]["code"]), ("error", "invalid_response"))
                self.assertEqual(self.audited[-1][2], "invalid_response")

    def test_too_many_layers_is_invalid(self):
        self.fake.script = [layer(f"sha256:{i:064d}", 10, 1) for i in range(5)]
        with mock.patch.object(lm, "MAX_LAYERS", 3):
            events = self.drain(self.pull())
        self.assertEqual(events[-1][1]["code"], "invalid_response")

    def test_ollama_error_frame_stays_out_of_the_stream_but_is_audited(self):
        self.fake.script = [frame(error="pull model manifest: file does not exist")]
        events = self.drain(self.pull())
        self.assertEqual((events[-1][0], events[-1][1]["code"]), ("error", "ollama_error"))
        self.assertNotIn("manifest", json.dumps(events))
        self.assertEqual(self.audited[-1], ("failed", LLAMA, "ollama_error", "pull model manifest: file does not exist"))

    def test_path_like_text_is_scrubbed_from_the_audited_ollama_message(self):
        self.fake.script = [frame(error="write C:\\Users\\someone\\.ollama\\models\\blobs\\sha256-ab: no space left on device (/home/x/.ollama)")]
        self.drain(self.pull())
        text = self.audited[-1][3]
        self.assertIn("no space left on device", text)
        self.assertNotIn("someone", text)
        self.assertNotIn("/home", text)
        self.assertIn("<path>", text)

    def test_stream_closing_without_success_is_a_failure(self):
        self.fake.script = [frame(status="pulling manifest")]
        self.assertEqual(self.drain(self.pull())[-1][1]["code"], "ollama_unreachable")

    def test_late_reader_still_gets_the_final_event(self):
        self.fake.script = [frame(status="success")]
        job = self.pull()
        job.finished.wait(10)
        self.assertEqual(self.drain(job)[-1][0], "done")


class RejectionTests(Base):
    def test_names_outside_the_catalog_never_reach_ollama(self):
        for name in ("llama3.2", "llama3.2:latest", "evil:1b", "../../etc/passwd", "llama3.2:1b ", "LLAMA3.2:1B", "http://evil/x:1", "", None, 5, [LLAMA]):
            with self.subTest(name):
                with self.assertRaises(lm.NotInCatalog):
                    self.pull(name)
        self.assertEqual((self.fake.requests, self.audited, lm.snapshot()), ([], [], None))

    def test_low_disk_is_rejected_before_anything_starts(self):
        needed = lm.required_bytes(entry())
        self.disk.stop()
        for free, rejected in ((needed - 1, True), (needed, False)):
            with self.subTest(free=free), mock.patch.object(lm, "disk_free_bytes", return_value=free):
                self.fake.script = [frame(status="success")]
                if rejected:
                    with self.assertRaises(lm.InsufficientDisk) as caught:
                        self.pull()
                    self.assertEqual((caught.exception.required, caught.exception.free), (needed, free))
                    self.assertEqual((self.fake.pull_bodies, self.audited, lm.snapshot()), ([], [], None))
                else:
                    self.assertEqual(self.drain(self.pull())[-1][0], "done")
        self.disk.start()

    def test_a_model_already_installed_only_needs_the_difference_in_space(self):
        item = entry()
        self.fake.tags = {"models": [{"name": LLAMA, "size": item["size_bytes"]}]}
        needed = lm.required_bytes(item)
        self.disk.stop()
        with mock.patch.object(lm, "disk_free_bytes", return_value=lm.DISK_RESERVE_MIN):
            self.fake.script = [frame(status="success")]
            self.assertEqual(self.drain(self.pull())[-1][0], "done")  # terpasang penuh: tinggal cadangan minimum
        with mock.patch.object(lm, "disk_free_bytes", return_value=lm.DISK_RESERVE_MIN - 1):
            with self.assertRaises(lm.InsufficientDisk):
                self.pull()
        self.assertGreater(needed, lm.DISK_RESERVE_MIN)
        self.disk.start()

    def test_unknown_free_space_does_not_block(self):
        self.disk.stop()
        self.fake.script = [frame(status="success")]
        with mock.patch.object(lm, "disk_free_bytes", return_value=None):
            self.assertEqual(self.drain(self.pull())[-1][0], "done")
        self.disk.start()

    def test_second_download_is_rejected_while_one_runs(self):
        self.fake.script = [self.fake.gate()]
        first = self.pull()
        with self.assertRaises(lm.Busy):
            self.pull("qwen3:4b")
        self.assertEqual(lm.snapshot()["model"], LLAMA)
        self.assertIs(lm.cancel(), first)
        self.fake.script = [frame(status="success")]
        self.assertEqual(self.drain(self.pull("qwen3:4b"))[-1][0], "done")

    def test_simultaneous_starts_admit_exactly_one(self):
        self.fake.script = [self.fake.gate()]
        refs = ["llama3.2:1b", "llama3.2:3b", "qwen3:4b", "qwen3:8b", "gemma3:4b", "qwen2.5-coder:7b"]
        barrier, results = threading.Barrier(len(refs)), []

        def start(ref):
            barrier.wait()
            try:
                results.append(("ok", self.pull(ref).ref))
            except lm.Busy:
                results.append(("busy", ref))

        threads = [threading.Thread(target=start, args=(ref,)) for ref in refs]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(30)
        self.assertEqual(sorted(kind for kind, _ in results), ["busy"] * (len(refs) - 1) + ["ok"])
        self.assertEqual(len(self.fake.pull_bodies) <= 1, True)

    def test_ollama_not_running_fails_at_once_and_leaves_no_job(self):
        with ollama_down():
            with self.assertRaises(lm.PullError) as caught:
                self.pull()
        self.assertEqual(caught.exception.code, "ollama_unreachable")
        self.assertEqual(self.audited, [("failed", LLAMA, "ollama_unreachable", None)])
        self.assertIsNone(lm.snapshot())
        self.fake.script = [frame(status="success")]
        self.assertEqual(self.drain(self.pull())[-1][0], "done")

    def test_ollama_refusing_the_request_is_ollama_error(self):
        self.fake.pull_status = 500
        with self.assertRaises(lm.PullError) as caught:
            self.pull()
        self.assertEqual(caught.exception.code, "ollama_error")
        self.assertIsNone(lm.snapshot())
        self.assertEqual(self.audited[-1][:3], ("failed", LLAMA, "ollama_error"))


class CloudTests(Base):
    def test_cloud_model_without_sign_in_is_rejected_before_pull(self):
        self.fake.me_status = 401
        with self.assertRaises(lm.SigninRequired):
            self.pull(CLOUD)
        self.assertEqual(self.fake.requests, [("POST", "/api/me")])
        self.assertEqual((self.audited, lm.snapshot()), ([], None))

    def test_cloud_model_with_sign_in_only_registers_the_tag(self):
        self.fake.script = [frame(status="pulling manifest"), frame(status="success")]
        with mock.patch.object(lm, "disk_free_bytes", side_effect=AssertionError("cloud tags have no download")):
            events = self.drain(self.pull(CLOUD))
        self.assertEqual(events[-1][0], "done")
        self.assertEqual(self.fake.pull_bodies, [{"model": CLOUD, "stream": True}])
        self.assertEqual(self.fake.requests[0], ("POST", "/api/me"))

    def test_sign_in_check_fails_closed(self):
        self.fake.me_status = 500
        with self.assertRaises(lm.PullError) as caught:
            self.pull(CLOUD)
        self.assertEqual(caught.exception.code, "ollama_error")
        with ollama_down():
            with self.assertRaises(lm.PullError) as caught:
                self.pull(CLOUD)
        self.assertEqual(caught.exception.code, "ollama_unreachable")
        self.assertEqual(self.fake.pull_bodies, [])


class RouteTests(Base):
    def setUp(self):
        super().setUp()
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)

    def audit_rows(self):
        return [(r["tool"], r["decision"], r["actor"], json.loads(r["detail"])) for r in db.rows("SELECT tool, decision, actor, detail FROM audit_log ORDER BY id")]

    def post(self, body):
        return self.client.post("/api/providers/local/pull", json=body)

    def test_models_route_lists_the_catalog_with_installed_state(self):
        self.fake.tags = {"models": [{"name": LLAMA, "size": 1_300_000_000}]}
        body = self.client.get("/api/providers/local/models").json()
        self.assertTrue(body["ollama_reachable"])
        self.assertEqual({item["ref"] for item in body["models"] if item["installed"]}, {LLAMA})
        self.assertEqual(len(body["models"]), len(lm.load()))
        self.assertNotIn(str(Path.home()), json.dumps(body))

    def test_models_route_with_an_invalid_catalog_is_500_catalog_invalid(self):
        with mock.patch.object(lm, "load", side_effect=lm.CatalogError("rusak")):
            response = self.client.get("/api/providers/local/models")
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (500, "catalog_invalid"))

    def test_pull_streams_progress_and_audits_start_and_finish(self):
        digest = "sha256:" + "a" * 64
        self.fake.script = [frame(status="pulling manifest"), layer(digest, 100, 40), layer(digest, 100, 100), frame(status="success")]
        response = self.post({"model": LLAMA})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.headers["content-type"].startswith("text/event-stream"))
        events = parse_sse(response.text)
        self.assertIn((40, 100), [(d["completed"], d["total"]) for k, d in events if k == "progress"])
        self.assertEqual((events[-1][0], events[-1][1]["state"]), ("done", "done"))
        rows = self.audit_rows()
        self.assertEqual([(r[0], r[1], r[2], r[3]["result"], r[3]["model"]) for r in rows], [("providers", "approved", "user", "started", LLAMA), ("providers", "approved", "user", "completed", LLAMA)])

    def test_names_outside_the_catalog_and_bad_bodies_are_rejected(self):
        for body in ({"model": "evil:1b"}, {"model": "llama3.2"}, {"model": "../../x"}, {"model": "http://evil/x"}):
            response = self.post(body)
            self.assertEqual((response.status_code, response.json()["detail"]["code"]), (404, "not_in_catalog"), body)
        for body in ({}, {"model": LLAMA, "host": "evil"}, {"model": LLAMA, "url": "http://evil"}, {"model": "x" * 101}, {"model": 5}, {"model": None}):
            self.assertEqual(self.post(body).status_code, 422, body)
        self.assertEqual((self.fake.requests, self.audit_rows()), ([], []))

    def test_low_disk_is_507_with_sizes_and_nothing_started(self):
        with mock.patch.object(lm, "disk_free_bytes", return_value=1000):
            response = self.post({"model": LLAMA})
        detail = response.json()["detail"]
        self.assertEqual((response.status_code, detail["code"], detail["free_bytes"], detail["required_bytes"]), (507, "insufficient_disk", 1000, lm.required_bytes(entry())))
        self.assertEqual((self.fake.pull_bodies, self.audit_rows()), ([], []))

    def test_second_download_is_409_and_delete_cancels_the_first(self):
        self.fake.script = [self.fake.gate()]
        first = self.pull()
        response = self.post({"model": "qwen3:4b"})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "pull_in_progress"))
        self.assertEqual(self.client.get("/api/providers/local/models").json()["pull"]["model"], LLAMA)
        cancelled = self.client.delete("/api/providers/local/pull")
        self.assertEqual((cancelled.status_code, cancelled.json()), (200, {"status": "cancelled", "model": LLAMA}))
        self.assertEqual(first.state, "cancelled")
        self.assertEqual(self.client.delete("/api/providers/local/pull").json(), {"status": "idle"})

    def test_cancel_is_audited_by_the_download_itself(self):
        lm_audit = self.client.app  # rute memasang `_audit_pull`; di sini unduhan dimulai lewat rute lain lalu dibatalkan
        self.fake.script = [layer("sha256:" + "a" * 64, 100, 1), self.fake.gate()]
        from routers import providers

        job = lm.begin_pull(LLAMA, providers._audit_pull)
        self.assertEqual(self.client.delete("/api/providers/local/pull").json()["status"], "cancelled")
        self.assertEqual(job.state, "cancelled")
        self.assertEqual([(r[1], r[3]["result"]) for r in self.audit_rows()], [("approved", "started"), ("approved", "cancelled")])
        self.assertIsNotNone(lm_audit)

    def test_cloud_without_sign_in_is_409_and_with_sign_in_streams(self):
        self.fake.me_status = 401
        response = self.post({"model": CLOUD})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "ollama_signin_required"))
        self.assertEqual(self.fake.pull_bodies, [])
        self.fake.me_status = 200
        self.fake.script = [frame(status="success")]
        self.assertEqual(parse_sse(self.post({"model": CLOUD}).text)[-1][0], "done")

    def test_ollama_not_running_is_503_and_audited(self):
        with ollama_down():
            response = self.post({"model": LLAMA})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (503, "ollama_unreachable"))
        (row,) = self.audit_rows()
        self.assertEqual((row[1], row[3]["result"], row[3]["code"]), ("failed", "failed", "ollama_unreachable"))

    def test_cancel_before_start_is_409_pull_cancelled(self):
        with mock.patch.object(lm, "begin_pull", side_effect=lm.PullError("cancelled")):
            response = self.post({"model": LLAMA})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "pull_cancelled"))

    def test_ollama_refusing_is_502(self):
        self.fake.pull_status = 500
        response = self.post({"model": LLAMA})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (502, "ollama_error"))

    def test_failure_midway_is_an_error_event_and_a_failed_audit_row_without_ollama_text_in_the_stream(self):
        self.fake.script = [frame(error="disk exploded at C:\\Users\\someone\\.ollama")]
        response = self.post({"model": LLAMA})
        events = parse_sse(response.text)
        self.assertEqual((events[-1][0], events[-1][1]["code"]), ("error", "ollama_error"))
        self.assertNotIn("someone", response.text)
        failed = [r for r in self.audit_rows() if r[1] == "failed"]
        self.assertEqual(len(failed), 1)
        self.assertEqual(failed[0][3]["code"], "ollama_error")

    def test_routes_are_not_reachable_from_remote_devices(self):
        import remote_access

        for method, path in (("GET", "/api/providers/local/models"), ("POST", "/api/providers/local/pull"), ("DELETE", "/api/providers/local/pull")):
            self.assertFalse(remote_access.is_allowed(method, path), (method, path))

    def test_only_the_providers_router_imports_local_models(self):
        root = Path(__file__).resolve().parent
        folders = (root, *(root / name for name in ("routers", "chat_pipeline", "store", "providers", "supervisor", "tools")))
        users = {path.name for folder in folders if folder.is_dir() for path in folder.glob("*.py") if not path.name.startswith("test_") and path.name != "local_models.py" and ("import local_models" in (text := path.read_text(encoding="utf-8")) or "from local_models" in text)}
        self.assertEqual(users, {"providers.py", "context_usage.py", "storage_scan.py", "storage_clean.py"})  # bukan tool agent: tidak ada modul tool atau MCP yang mengimpornya; context_usage hanya membaca batas konteks (31.9i, POST /api/show); storage_scan hanya GET daftar model (36.12b)


if __name__ == "__main__":
    unittest.main()
