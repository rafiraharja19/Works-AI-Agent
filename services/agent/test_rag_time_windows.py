"""Phase 259: jendela waktu RAG (zona Asia/Jakarta), aturan visibilitas, dan filter query agenda/tugas/kalender."""

import importlib.util
import os
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import ModuleType, SimpleNamespace
from unittest import mock

from rag_time import is_reminder_visible, resolve_time_window


def _utc(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


class TimeWindowTests(unittest.TestCase):
    def setUp(self) -> None:
        env = mock.patch.dict(os.environ, {"APP_TIMEZONE": "Asia/Jakarta"})
        env.start()
        self.addCleanup(env.stop)

    def test_besok_just_before_wib_midnight(self) -> None:
        # 2026-10-07 16:59:59 UTC = 23:59:59 WIB (7 Okt) → "besok" = 8 Okt WIB = 7 Okt 17:00 UTC .. 8 Okt 17:00 UTC
        window = resolve_time_window("agenda besok", _utc("2026-10-07T16:59:59"))
        self.assertEqual((window.start, window.end), (_utc("2026-10-07T17:00:00"), _utc("2026-10-08T17:00:00")))

    def test_besok_just_after_wib_midnight_moves_a_day(self) -> None:
        window = resolve_time_window("agenda besok", _utc("2026-10-07T17:00:00"))  # 00:00 WIB 8 Okt
        self.assertEqual((window.start, window.end), (_utc("2026-10-08T17:00:00"), _utc("2026-10-09T17:00:00")))

    def test_hari_ini_and_lusa(self) -> None:
        now = _utc("2026-10-07T05:00:00")  # 12:00 WIB 7 Okt
        today = resolve_time_window("jadwal hari ini", now)
        self.assertEqual((today.start, today.end), (_utc("2026-10-06T17:00:00"), _utc("2026-10-07T17:00:00")))
        lusa = resolve_time_window("Ada apa LUSA?", now)
        self.assertEqual((lusa.start, lusa.end), (_utc("2026-10-08T17:00:00"), _utc("2026-10-09T17:00:00")))

    def test_two_day_phrases_form_one_range(self) -> None:
        window = resolve_time_window("hari ini dan besok", _utc("2026-10-07T05:00:00"))
        self.assertEqual((window.start, window.end), (_utc("2026-10-06T17:00:00"), _utc("2026-10-08T17:00:00")))

    def test_minggu_ini_on_sunday_and_monday(self) -> None:
        # 11 Okt 2026 = Minggu (WIB). Minggu ini = Senin 5 Okt 00:00 WIB .. Senin 12 Okt 00:00 WIB.
        sunday = resolve_time_window("tugas minggu ini", _utc("2026-10-11T05:00:00"))
        self.assertEqual((sunday.start, sunday.end), (_utc("2026-10-04T17:00:00"), _utc("2026-10-11T17:00:00")))
        # 12 Okt 00:30 WIB (= 11 Okt 17:30 UTC) sudah Senin → minggu berikutnya.
        monday = resolve_time_window("tugas minggu ini", _utc("2026-10-11T17:30:00"))
        self.assertEqual((monday.start, monday.end), (_utc("2026-10-11T17:00:00"), _utc("2026-10-18T17:00:00")))

    def test_minggu_depan(self) -> None:
        window = resolve_time_window("deadline minggu depan", _utc("2026-10-07T05:00:00"))
        self.assertEqual((window.start, window.end), (_utc("2026-10-11T17:00:00"), _utc("2026-10-18T17:00:00")))

    def test_day_phrase_beats_week_phrase(self) -> None:
        window = resolve_time_window("besok atau minggu ini", _utc("2026-10-07T05:00:00"))
        self.assertEqual((window.start, window.end), (_utc("2026-10-07T17:00:00"), _utc("2026-10-08T17:00:00")))

    def test_general_question_is_next_seven_days(self) -> None:
        now = _utc("2026-10-07T05:00:00")
        for message in ("apa saja deadline saya?", "", None):
            window = resolve_time_window(message, now)
            self.assertEqual((window.start, window.end), (now, _utc("2026-10-14T05:00:00")))

    def test_whole_word_matching(self) -> None:
        now = _utc("2026-10-07T05:00:00")
        window = resolve_time_window("ceritakan tentang besokan", now)  # bukan kata "besok"
        self.assertEqual(window.start, now)

    def test_invalid_timezone_falls_back_to_jakarta(self) -> None:
        with mock.patch.dict(os.environ, {"APP_TIMEZONE": "Bukan/Zona"}):
            window = resolve_time_window("besok", _utc("2026-10-07T16:59:59"))
        self.assertEqual(window.start, _utc("2026-10-07T17:00:00"))


class VisibilityTests(unittest.TestCase):
    NOW = _utc("2026-10-07T05:00:00")

    def visible(self, **row) -> bool:
        return is_reminder_visible(row, self.NOW)

    def test_before_visibility_start_is_hidden(self) -> None:
        self.assertFalse(self.visible(at="2026-10-09T00:00:00Z", visibility_start="2026-10-08T00:00:00Z"))

    def test_visibility_end_decides_when_present(self) -> None:
        self.assertFalse(self.visible(at="2026-10-09T00:00:00Z", visibility_end="2026-10-06T00:00:00Z"))
        self.assertTrue(self.visible(at="2026-10-01T00:00:00Z", visibility_end="2026-10-08T00:00:00Z"))

    def test_inside_window_is_visible(self) -> None:
        self.assertTrue(
            self.visible(
                at="2026-10-01T00:00:00Z", visibility_start="2026-10-06T00:00:00Z", visibility_end="2026-10-08T00:00:00Z"
            )
        )

    def test_republished_past_deadline_is_visible(self) -> None:
        self.assertTrue(self.visible(at="2026-10-01T00:00:00Z", republish_until="2026-10-08T00:00:00Z"))

    def test_past_deadline_without_republish_is_hidden(self) -> None:
        self.assertFalse(self.visible(at="2026-10-06T00:00:00Z"))
        self.assertFalse(self.visible(at="2026-10-01T00:00:00Z", republish_until="2026-10-05T00:00:00Z"))

    def test_before_deadline_is_visible(self) -> None:
        self.assertTrue(self.visible(at="2026-10-09T00:00:00Z"))


def _load_rag() -> ModuleType:
    """Muat rag.py terisolasi tanpa .env atau klien Supabase sungguhan."""
    config = ModuleType("config")
    config.SUPABASE_URL = "https://test.invalid"
    config.SUPABASE_SERVICE_ROLE_KEY = "test-only-key"
    spec = importlib.util.spec_from_file_location("_phase259_rag_under_test", Path(__file__).with_name("rag.py"))
    module = importlib.util.module_from_spec(spec)
    with mock.patch("supabase.create_client", return_value=mock.Mock()), mock.patch.dict(sys.modules, {"config": config}):
        spec.loader.exec_module(module)
    return module


class _RecordingQuery:
    """Query Supabase palsu: mencatat filter, mengembalikan baris per tabel."""

    def __init__(self, tables: dict, calls: list, table: str) -> None:
        self.tables, self.calls, self.table, self.filters = tables, calls, table, []

    def __getattr__(self, name: str):
        def method(*args, **kwargs):
            self.filters.append((name, args))
            return self

        return method

    def execute(self):
        self.calls.append((self.table, list(self.filters)))
        return SimpleNamespace(data=list(self.tables.get(self.table, [])))


class RetrievalFilterTests(unittest.TestCase):
    NOW = _utc("2026-10-07T05:00:00")

    @classmethod
    def setUpClass(cls) -> None:
        cls.rag = _load_rag()

    def setUp(self) -> None:
        env = mock.patch.dict(os.environ, {"APP_TIMEZONE": "Asia/Jakarta"})
        env.start()
        self.addCleanup(env.stop)

    def _client(self, tables: dict):
        calls: list = []
        client = mock.Mock()
        client.table.side_effect = lambda name: _RecordingQuery(tables, calls, name)
        return client, calls

    def _run(self, function: str, message: str, tables: dict, user_id: str = "u1"):
        client, calls = self._client(tables)
        with mock.patch.object(self.rag, "supabase", client), mock.patch(
            "rag_time.datetime", wraps=datetime
        ) as fake_datetime, mock.patch("builtins.print"):
            fake_datetime.now.return_value = self.NOW
            fake_datetime.fromisoformat = datetime.fromisoformat
            result = getattr(self.rag, function)(query=message, user_id=user_id)
        return result, calls

    def test_query_has_window_filters_for_besok(self) -> None:
        row = {"id": "r1", "title": "Kuis", "at": "2026-10-08T03:00:00+00:00"}
        result, calls = self._run("retrieve_reminders", "agenda besok", {"reminders": [row]})
        filters = dict((name, args) for name, args in calls[0][1])
        self.assertEqual(filters["gte"], ("at", "2026-10-07T17:00:00+00:00"))
        self.assertEqual(filters["lt"], ("at", "2026-10-08T17:00:00+00:00"))
        self.assertTrue(result.found)

    def test_calendar_and_tasks_also_filter_by_window(self) -> None:
        row = {"id": "r1", "title": "Ujian", "at": "2026-10-09T03:00:00+00:00", "category": "tugas"}
        for function in ("retrieve_calendar", "retrieve_tasks"):
            with self.subTest(function=function):
                _, calls = self._run(function, "apa saja minggu ini", {"reminders": [row]})
                names = [name for name, _ in calls[0][1]]
                self.assertIn("gte", names)
                self.assertIn("lt", names)

    def test_hidden_rows_are_dropped(self) -> None:
        rows = [
            {"id": "ok", "title": "A", "at": "2026-10-09T03:00:00+00:00"},
            {"id": "hidden", "title": "B", "at": "2026-10-09T03:00:00+00:00", "visibility_start": "2026-10-20T00:00:00+00:00"},
        ]
        result, _ = self._run("retrieve_calendar", "minggu ini", {"reminders": rows})
        self.assertEqual([item["id"] for item in result.data], ["ok"])

    def test_tasks_drop_personally_completed_but_reminders_only_flag(self) -> None:
        rows = [
            {"id": "done", "title": "A", "at": "2026-10-09T03:00:00+00:00"},
            {"id": "todo", "title": "B", "at": "2026-10-09T04:00:00+00:00"},
        ]
        completions = [{"reminder_id": "done", "user_id": "u1", "category": "tugas", "completed_at": "2026-10-06T00:00:00Z"}]
        tables = {"reminders": rows, "reminder_completions": completions}
        tasks, _ = self._run("retrieve_tasks", "tugas saya", tables)
        self.assertEqual([item["id"] for item in tasks.data], ["todo"])
        reminders, _ = self._run("retrieve_reminders", "agenda minggu ini", tables)
        flags = {item["id"]: item["personal_is_completed"] for item in reminders.data}
        self.assertEqual(flags, {"done": True, "todo": False})

    def test_no_completion_lookup_without_user(self) -> None:
        rows = [{"id": "r1", "title": "A", "at": "2026-10-09T03:00:00+00:00"}]
        result, calls = self._run("retrieve_reminders", "agenda minggu ini", {"reminders": rows}, user_id=None)
        self.assertEqual([table for table, _ in calls], ["reminders"])
        self.assertIs(result.data[0]["personal_is_completed"], False)


if __name__ == "__main__":
    unittest.main()
