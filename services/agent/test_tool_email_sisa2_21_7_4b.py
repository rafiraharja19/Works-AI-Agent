"""Fase 21.7-4b (E-05, E-16, E-18, E-21, E-23, E-24, B-F13): batas kata di regex konteks, nama/MIME klien dibersihkan, DOCX berbatas,
baris data berawalan persen tidak dibuang, hasil tool string/list ikut dipangkas, tunggu berkas Gemini tidak berurutan, vault_fill menolak halaman yang berpindah."""

import os
import tempfile
import threading
import time
import unittest
from types import SimpleNamespace
from unittest import mock

import browser_control
import chat_files
import compaction
import file_extraction
import pdf_isolation
import tool_compress
import tools_vault
from store import db


class SourceLocatorTests(unittest.TestCase):
    def test_words_that_merely_start_with_a_locator_are_not_locators(self):  # E-05
        for text in ("selesai dihitung", "halo dunia", "pagelaran besar", "rowdy"):
            self.assertIsNone(file_extraction._SOURCE_LOCATOR_RE.search(text), text)

    def test_real_locators_still_match(self):
        for text in ("hal. 3", "page 2", "Sheet1", "sel B4", "p. 7", "tabel 2", "halaman3", "B12", "scan.pdf"):
            self.assertIsNotNone(file_extraction._SOURCE_LOCATOR_RE.search(text), text)

    def test_scenario_hint_needs_a_whole_word(self):
        self.assertIsNone(file_extraction._SCENARIO_HINT_RE.search("fitur opsional dan optional"))
        self.assertIsNotNone(file_extraction._SCENARIO_HINT_RE.search("Skenario optimis"))


class ClientFieldTests(unittest.TestCase):
    def test_names_lose_folders_and_control_characters(self):  # E-16
        self.assertEqual(chat_files.clean_file_name("../../etc/passwd"), "passwd")
        self.assertEqual(chat_files.clean_file_name("C:\\Users\\x\\laporan.pdf"), "laporan.pdf")
        self.assertEqual(chat_files.clean_file_name("a\x00b\nc.txt"), "abc.txt")
        self.assertEqual(chat_files.clean_file_name(""), "file")
        self.assertEqual(chat_files.clean_file_name(None), "file")
        self.assertEqual(len(chat_files.clean_file_name("x" * 900)), chat_files.MAX_NAME_CHARS)

    def test_mime_is_kept_only_in_valid_form(self):
        self.assertEqual(chat_files.clean_mime_type("Image/PNG"), "image/png")
        self.assertEqual(chat_files.clean_mime_type("application/vnd.ms-excel"), "application/vnd.ms-excel")
        for bad in ("text/html; charset=x", "image/png\r\nX: y", "no-slash", "", None, "a/b c", "x" * 300 + "/y"):
            self.assertIsNone(chat_files.clean_mime_type(bad), bad)

    def test_store_chat_files_saves_the_cleaned_values(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = os.path.join(tmp, "src.bin")
            with open(source, "wb") as handle:
                handle.write(b"hello")
            with mock.patch.object(db, "insert") as insert, mock.patch.object(chat_files, "_write_blob"), mock.patch.object(chat_files, "_used_bytes", return_value=0):
                result = chat_files.store_chat_files("c1", [{"name": "../x/evil\x00.html", "mime_type": "text/html; boundary=1", "path": source}])
            self.assertEqual(result[0]["name"], "evil.html")
            self.assertNotIn(";", result[0]["mime_type"] or "")
            self.assertEqual(insert.call_args[0][1]["name"], "evil.html")


class DocxGuardTests(unittest.TestCase):
    def test_oversized_content_is_refused(self):  # E-18
        with mock.patch.object(pdf_isolation, "DOCX_MAX_CONTENT_CHARS", 1000):
            with self.assertRaises(pdf_isolation.PdfContentTooLarge):
                pdf_isolation.render_docx_guarded("t", "x" * 1001, lambda title, content: b"x")

    def test_a_hung_build_times_out_and_keeps_its_slot_until_done(self):
        release = threading.Event()
        with mock.patch.dict(os.environ, {"PDF_RENDER_TIMEOUT_SECONDS": "1", "PDF_RENDER_MAX_CONCURRENCY": "1"}):
            slots = pdf_isolation._slot_semaphore()
            started = time.monotonic()
            with self.assertRaises(pdf_isolation.PdfRenderTimeout):
                pdf_isolation.render_docx_guarded("t", "c", lambda title, content: release.wait(30) and b"x")
            self.assertLess(time.monotonic() - started, 5)
            self.assertFalse(slots.acquire(blocking=False))  # thread belum selesai: slot masih dipakai
            release.set()
            for _ in range(50):
                if slots.acquire(blocking=False):
                    slots.release()
                    break
                time.sleep(0.05)
            else:
                self.fail("slot tidak dilepas setelah thread selesai")

    def test_build_errors_reach_the_caller_and_free_the_slot(self):
        def boom(title, content):
            raise pdf_isolation.DocumentExportError("rusak")

        with mock.patch.dict(os.environ, {"PDF_RENDER_MAX_CONCURRENCY": "1"}):
            with self.assertRaises(pdf_isolation.DocumentExportError):
                pdf_isolation.render_docx_guarded("t", "c", boom)
            self.assertEqual(pdf_isolation.render_docx_guarded("t", "c", lambda title, content: b"ok"), b"ok")


class ProgressTests(unittest.TestCase):
    def test_percent_data_lines_are_kept(self):  # E-21
        text = "\n".join(f"{i}% of users chose option {i}" for i in range(1, 6))
        self.assertEqual(tool_compress._drop_progress(text), text)

    def test_real_progress_lines_still_collapse(self):
        text = "10%\n20% 3MB/s\n[=====>   ] 60%\nselesai"
        out = tool_compress._drop_progress(text)
        self.assertIn("earlier progress lines omitted", out)
        self.assertIn("[=====>   ] 60%", out)
        self.assertNotIn("\n10%", "\n" + out)


class PruneTests(unittest.TestCase):
    def test_string_and_list_results_are_pruned_too(self):  # E-23
        big = "x" * 40_000
        messages = [{"parts": [{"type": "tool_result", "name": "t", "response": big if i % 2 == 0 else [big]}]} for i in range(8)]
        changed = compaction.prune_tool_results(messages, budget_chars=10_000, keep_rounds=2)
        self.assertGreaterEqual(changed, 2)
        self.assertTrue(messages[0]["parts"][0]["response"].get("pruned"))
        self.assertIsInstance(messages[-1]["parts"][0]["response"], (str, list))  # ronde terbaru utuh


class WaitTests(unittest.TestCase):
    @staticmethod
    def ref(name, state):
        return SimpleNamespace(name=name, display_name=name, state=SimpleNamespace(name=state))

    def test_waiting_is_shared_not_serial(self):  # E-24
        sleeps = []
        refs = [self.ref(f"f{i}", "PROCESSING") for i in range(4)]
        failed = file_extraction.wait_until_readable(refs, lambda n: self.ref(n, "PROCESSING"), attempts=3, sleep=sleeps.append)
        self.assertEqual(len(sleeps), 3)  # bukan 4 x 3
        self.assertEqual(failed, ["f0", "f1", "f2", "f3"])

    def test_files_turning_active_stop_the_wait_early(self):
        sleeps = []
        refs = [self.ref("a", "PROCESSING"), self.ref("b", "PROCESSING")]
        failed = file_extraction.wait_until_readable(refs, lambda n: self.ref(n, "ACTIVE"), attempts=5, sleep=sleeps.append)
        self.assertEqual((failed, len(sleeps)), ([], 1))

    def test_a_failing_lookup_is_logged_and_does_not_block_the_others(self):
        def get(name):
            if name == "a":
                raise RuntimeError("jaringan")
            return self.ref(name, "ACTIVE")

        refs = [self.ref("a", "PROCESSING"), self.ref("b", "PROCESSING")]
        with self.assertLogs(file_extraction.logger, "WARNING") as logs:
            failed = file_extraction.wait_until_readable(refs, get, attempts=3, sleep=lambda s: None)
        self.assertEqual(failed, ["a"])
        self.assertTrue(any("RuntimeError" in line for line in logs.output))


class VaultFillTests(unittest.TestCase):
    def run_apply(self, urls):
        manager = mock.Mock()
        manager.call.return_value = {"ok": True}
        with mock.patch.object(tools_vault, "_open_page_url", side_effect=urls), \
             mock.patch.object(tools_vault.vault, "resolve_for", return_value="rahasia"), \
             mock.patch.object(browser_control, "get_settings", return_value={"enabled": True}), \
             mock.patch("tools_local.audit_event"), \
             mock.patch("mcp_manager.manager", manager):
            result = tools_vault.apply({"name": "bank", "element": "Password", "target": "e1"})
        return result, manager

    def test_fill_is_refused_when_the_page_moved_to_another_site(self):  # B-F13
        result, manager = self.run_apply(["https://bank.example/login", "https://evil.example/login"])
        self.assertEqual(result.get("error"), "page_changed")
        manager.call.assert_not_called()

    def test_fill_proceeds_on_the_same_site(self):
        result, manager = self.run_apply(["https://bank.example/login", "https://bank.example/login?x=1"])
        self.assertTrue(result.get("ok"))
        manager.call.assert_called_once()


if __name__ == "__main__":
    unittest.main()
