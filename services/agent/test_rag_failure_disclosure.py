"""Tes RULE-022 Phase 233: bedakan data kosong dari kegagalan retrieval.

Jalankan dari Backend/ai: python -m unittest test_rag_failure_disclosure
Seluruh klien dan respons Supabase dipalsukan; tes tidak memakai jaringan.
"""

import importlib.util
import os
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest import mock

from prompt_builder import _format_rag_data, build_prompt
from schemas import ContextResult, RAGResult, RouteResult


EMPTY_CONTEXT = "No relevant Works data was found."
EMPTY_INSTRUCTION = (
    "No relevant Works data was found. Do not invent Works information."
)
FAILURE_CONTEXT = (
    "Works data could NOT be loaded because of a temporary system error. "
    "This does not mean the user has no tasks, reminders, or events: the answer is unknown, not empty."
)
FAILURE_INSTRUCTION = (
    "Works data could not be loaded because of a temporary system error. "
    "Do not say the user has no tasks, reminders, or events, and do not invent any. "
    "Open the answer with a sentence like 'Maaf, data Works Anda belum bisa dimuat saat ini.' "
    "Never write that no tasks, agenda, or reminders exist, are registered, or were found "
    "('tidak ada', 'tidak ditemukan', 'belum terdaftar'): their status is unknown. "
    "Then suggest checking the Works app or trying again shortly."
)


def _load_rag_without_services():
    """Muat source RAG terisolasi tanpa .env atau klien Supabase sungguhan."""
    config = ModuleType("config")
    config.SUPABASE_URL = "https://test.invalid"
    config.SUPABASE_SERVICE_ROLE_KEY = "test-only-key"
    spec = importlib.util.spec_from_file_location(
        "_phase233_rag_under_test", Path(__file__).with_name("rag.py")
    )
    module = importlib.util.module_from_spec(spec)
    # Kedua patch dipulihkan; modul rag/config milik tes lain tidak diganti.
    with mock.patch("supabase.create_client", return_value=mock.Mock()), \
            mock.patch.dict(sys.modules, {"config": config}):
        spec.loader.exec_module(module)
    return module


def _fake_supabase(*, data=None, error=None):
    query = mock.Mock()
    for method in ("select", "gte", "lt", "eq", "order", "limit"):
        getattr(query, method).return_value = query
    query.execute.return_value = SimpleNamespace(data=data)
    query.execute.side_effect = error
    client = mock.Mock()
    client.table.return_value = query
    return client, query


def _works_prompt(rag_result):
    return build_prompt(
        message="Apa saja tugas Works saya yang belum selesai?",
        route=RouteResult(
            intent="TASK_QUERY",
            complexity="LOW",
            needs_works_data=True,
            model="gemini-3.1-flash-lite-preview",
        ),
        context=ContextResult(recent_history=[]),
        rag_result=rag_result,
    ).system_instruction


class RAGRetrievalFailureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rag = _load_rag_without_services()

    def _assert_failure(self, function_name, source):
        client, query = _fake_supabase(error=RuntimeError("test outage"))
        with mock.patch.object(self.rag, "supabase", client), \
                mock.patch("builtins.print"):
            result = getattr(self.rag, function_name)()
        query.execute.assert_called_once_with()
        self.assertEqual(result.source, source)
        self.assertIs(result.found, False)
        self.assertEqual(result.data, [])
        self.assertEqual(result.error, "retrieval_failed")

    def test_retrieve_reminders_reports_failure(self):
        self._assert_failure("retrieve_reminders", "reminders")

    def test_retrieve_tasks_reports_failure(self):
        self._assert_failure("retrieve_tasks", "tasks")

    def test_retrieve_calendar_reports_failure(self):
        self._assert_failure("retrieve_calendar", "calendar")

    def test_empty_retrieval_has_no_error(self):
        for source in ("reminders", "tasks", "calendar"):
            with self.subTest(source=source):
                client, query = _fake_supabase(data=[])
                with mock.patch.object(self.rag, "supabase", client):
                    result = getattr(self.rag, f"retrieve_{source}")()
                query.execute.assert_called_once_with()
                self.assertEqual(result.source, source)
                self.assertIs(result.found, False)
                self.assertEqual(result.data, [])
                self.assertIsNone(result.error)

    def test_successful_retrieval_has_no_error(self):
        for source in ("reminders", "tasks", "calendar"):
            with self.subTest(source=source):
                client, query = _fake_supabase(
                    data=[{"id": "test-record", "title": "Tugas uji"}]
                )
                with mock.patch.object(self.rag, "supabase", client):
                    result = getattr(self.rag, f"retrieve_{source}")()
                query.execute.assert_called_once_with()
                self.assertEqual(result.source, source)
                self.assertIs(result.found, True)
                self.assertEqual(result.data[0]["id"], "test-record")
                self.assertIsNone(result.error)


class RAGFailurePromptTests(unittest.TestCase):
    def setUp(self):
        env = mock.patch.dict(os.environ)
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("AI_RAG_FAILURE_DISCLOSURE", None)
        self.failed = RAGResult(
            source="tasks", data=[], found=False, error="retrieval_failed"
        )
        self.empty = RAGResult(source="tasks", data=[], found=False)

    def test_legacy_rag_result_constructor_remains_valid(self):
        self.assertIsNone(self.empty.error)
        self.assertIsNone(RAGResult("tasks", [], False).error)

    def test_default_formatter_discloses_failure(self):
        self.assertEqual(_format_rag_data(self.failed), FAILURE_CONTEXT)
        self.assertIn("could NOT be loaded", _format_rag_data(self.failed))

    def test_empty_formatter_keeps_legacy_text(self):
        self.assertEqual(_format_rag_data(self.empty), EMPTY_CONTEXT)

    def test_default_public_prompt_discloses_failure(self):
        prompt = _works_prompt(self.failed)
        self.assertIn(FAILURE_CONTEXT, prompt)
        self.assertIn(FAILURE_INSTRUCTION, prompt)
        self.assertIn("Do not say the user has no tasks", prompt)
        self.assertNotIn(EMPTY_INSTRUCTION, prompt)

    def test_empty_public_prompt_keeps_legacy_instruction(self):
        prompt = _works_prompt(self.empty)
        self.assertIn(EMPTY_CONTEXT, prompt)
        self.assertIn(EMPTY_INSTRUCTION, prompt)
        self.assertNotIn(FAILURE_INSTRUCTION, prompt)

    def test_off_flags_restore_legacy_formatter_and_instruction(self):
        for flag in ("0", "false", "no", "off", " FALSE ", " No ", " OFF "):
            with self.subTest(flag=flag), mock.patch.dict(
                os.environ, {"AI_RAG_FAILURE_DISCLOSURE": flag}
            ):
                self.assertEqual(_format_rag_data(self.failed), EMPTY_CONTEXT)
                prompt = _works_prompt(self.failed)
                self.assertIn(EMPTY_INSTRUCTION, prompt)
                self.assertNotIn(FAILURE_CONTEXT, prompt)
                self.assertNotIn(FAILURE_INSTRUCTION, prompt)


if __name__ == "__main__":
    unittest.main()
