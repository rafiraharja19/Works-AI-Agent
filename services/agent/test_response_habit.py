"""Tes kebiasaan ringkas terpelajar (Phase 145, tanpa jaringan).

Jalankan: GEMINI_API_KEY=x python -m unittest test_response_habit (dari Backend/ai)
"""

import os
import unittest
from unittest import mock

import response_habit as rh


def rows(spec):
    """spec: list (conversation_id, text) terbaru-dulu."""

    return [{"conversation_id": c, "text": t} for c, t in spec]


def habit_rows():
    # 12 pesan, 5 meminta ringkas, tersebar di 3 percakapan; yang terbaru memuat permintaan ringkas.
    return rows(
        [
            ("c1", "Apa itu API? singkat saja"),
            ("c1", "Jelaskan lebih sederhana."),
            ("c1", "terus bedanya dengan SDK?"),
            ("c2", "Ringkas materi bab 3"),
            ("c2", "apa itu normalisasi"),
            ("c2", "contohnya?"),
            ("c3", "Jelaskan lebih sederhana."),
            ("c3", "cara bikin tabel di word"),
            ("c3", "kenapa error 404"),
            ("c3", "halo"),
            ("c1", "rangkum singkat"),
            ("c1", "apa itu cache"),
        ]
    )


class FakeStore:
    def __init__(self, data=None, error=None):
        self.data, self.error, self.calls = data or [], error, 0

    def recent_user_messages(self, user_id):
        self.calls += 1
        if self.error:
            raise self.error
        return self.data


class FakeMemory:
    def __init__(self, values=None):
        self.values = values or {}

    def active_values(self, user_id):
        return self.values


class HabitFromMessagesTests(unittest.TestCase):
    def test_consistent_brief_requests_across_conversations_is_a_habit(self):
        self.assertTrue(rh.brief_habit_from_messages(habit_rows()))

    def test_too_few_messages_is_not_a_habit(self):
        self.assertFalse(rh.brief_habit_from_messages(habit_rows()[:7]))

    def test_too_few_brief_requests_is_not_a_habit(self):
        data = habit_rows()
        for item in data:
            if item["text"] in {"Ringkas materi bab 3", "rangkum singkat"}:
                item["text"] = "tanpa permintaan khusus"
        self.assertFalse(rh.brief_habit_from_messages(data))  # tinggal 3

    def test_single_conversation_is_not_a_habit(self):
        data = [{"conversation_id": "c1", "text": r["text"]} for r in habit_rows()]
        self.assertFalse(rh.brief_habit_from_messages(data))

    def test_low_ratio_is_not_a_habit(self):
        data = habit_rows() + rows([("c%d" % (i % 3 + 1), "pertanyaan biasa nomor %d" % i) for i in range(20)])
        self.assertFalse(rh.brief_habit_from_messages(data))

    def test_stale_brief_requests_are_not_a_habit(self):
        # Rasio masih lolos (10/22) tetapi 10 pesan terbaru tidak ada permintaan ringkas -> kebiasaan sudah tidak berlaku.
        old = rows([("c%d" % (i % 3 + 1), "jawab singkat soal %d" % i) for i in range(10)] + [("c1", "tanya biasa"), ("c2", "tanya lagi")])
        recent = rows([("c1", "pertanyaan biasa %d" % i) for i in range(10)])
        self.assertTrue(rh.brief_habit_from_messages(old))
        self.assertFalse(rh.brief_habit_from_messages(recent + old))

    def test_recent_detail_requests_cancel_the_habit(self):
        recent = rows([("c1", "jelaskan secara detail topik %d" % i) for i in range(3)])
        self.assertFalse(rh.brief_habit_from_messages(recent + habit_rows()))


class PrefersBriefForUserTests(unittest.TestCase):
    def setUp(self):
        rh.clear_cache()
        os.environ.pop(rh.FLAG_ENV, None)

    def test_explicit_preference_wins_over_history(self):
        store = FakeStore(habit_rows())
        self.assertTrue(rh.prefers_brief_for_user("u1", memory=FakeMemory({"response_length": "brief"}), store=FakeStore([])))
        rh.clear_cache()
        self.assertFalse(rh.prefers_brief_for_user("u1", memory=FakeMemory({"response_length": "detailed"}), store=store))
        self.assertEqual(store.calls, 0)

    def test_history_habit_is_used_without_explicit_preference(self):
        self.assertTrue(rh.prefers_brief_for_user("u1", memory=FakeMemory(), store=FakeStore(habit_rows())))

    def test_cache_avoids_second_store_call(self):
        store = FakeStore(habit_rows())
        clock = [1000.0]
        rh.prefers_brief_for_user("u1", memory=FakeMemory(), store=store, now=lambda: clock[0])
        rh.prefers_brief_for_user("u1", memory=FakeMemory(), store=store, now=lambda: clock[0] + 10)
        self.assertEqual(store.calls, 1)
        rh.prefers_brief_for_user("u1", memory=FakeMemory(), store=store, now=lambda: clock[0] + rh.CACHE_TTL_SECONDS + 1)
        self.assertEqual(store.calls, 2)

    def test_store_failure_means_no_habit(self):
        self.assertFalse(rh.prefers_brief_for_user("u1", memory=FakeMemory(), store=FakeStore(error=RuntimeError("db"))))

    def test_flag_off_and_missing_user(self):
        with mock.patch.dict(os.environ, {rh.FLAG_ENV: "off"}):
            self.assertFalse(rh.prefers_brief_for_user("u1", memory=FakeMemory(), store=FakeStore(habit_rows())))
        self.assertFalse(rh.prefers_brief_for_user(None, memory=FakeMemory(), store=FakeStore(habit_rows())))


class RichHabitTests(unittest.TestCase):
    def setUp(self):
        import rollout

        flags = mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "rich", rh.FLAG_ENV: "on"})
        flags.start()
        self.addCleanup(flags.stop)
        token = rollout._legacy_request.set(False)
        self.addCleanup(rollout._legacy_request.reset, token)
        rh.clear_cache()
        self.addCleanup(rh.clear_cache)

    def strong_rows(self):
        return rows([
            ("c%d" % (i % 4), "Jawab singkat saja" if i < 8 else "Pertanyaan biasa")
            for i in range(12)
        ])

    def test_rich_needs_stronger_cross_conversation_evidence(self):
        self.assertFalse(rh.brief_habit_from_messages(habit_rows()))
        self.assertTrue(rh.brief_habit_from_messages(self.strong_rows()))
        self.assertFalse(rh.brief_habit_from_messages(self.strong_rows()[:11]))
        three_conversations = self.strong_rows()
        for item in three_conversations:
            if item["conversation_id"] == "c3":
                item["conversation_id"] = "c0"
        self.assertFalse(rh.brief_habit_from_messages(three_conversations))

    def test_simple_language_and_negated_brief_do_not_count(self):
        for text in ("Lebih sederhana", "Sederhanakan penjelasannya", "Bahasa awam untuk pemula", "Jangan ringkas"):
            with self.subTest(text=text):
                self.assertFalse(rh.brief_habit_from_messages(rows([
                    ("c%d" % (i % 4), text) for i in range(12)
                ])))

    def test_legacy_and_rich_cache_entries_are_isolated(self):
        store = FakeStore(habit_rows())
        with mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"}):
            self.assertTrue(rh.prefers_brief_for_user("same-user", memory=FakeMemory(), store=store, now=lambda: 1000))
        self.assertFalse(rh.prefers_brief_for_user("same-user", memory=FakeMemory(), store=store, now=lambda: 1001))
        self.assertFalse(rh.prefers_brief_for_user("same-user", memory=FakeMemory(), store=store, now=lambda: 1002))
        self.assertEqual(store.calls, 2)

    def test_explicit_preference_is_resolved_without_history_io(self):
        store = FakeStore(error=AssertionError("history must not be fetched"))
        self.assertTrue(rh.prefers_brief_for_user("u-rich", memory=FakeMemory({"response_length": "brief"}), store=store))
        self.assertEqual(store.calls, 0)


class SqliteHabitStoreTests(unittest.TestCase):
    """Store produksi pada SQLite :memory: sungguhan."""

    def setUp(self):
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        self.db = db

    def conversation(self, last_message_at):
        return self.db.insert("conversations", {"last_message_at": last_message_at})["id"]

    def say(self, conversation_id, role, content, at):
        return self.db.insert("messages", {"conversation_id": conversation_id, "role": role, "content": content, "created_at": at})

    def test_empty_database_has_no_history(self):
        self.assertEqual(rh.SqliteHabitStore().recent_user_messages("u1"), [])

    def test_only_user_messages_newest_first_across_recent_conversations(self):
        old = self.conversation("2026-10-01T00:00:00.000000+00:00")
        new = self.conversation("2026-10-02T00:00:00.000000+00:00")
        self.say(old, "user", "lama", "2026-10-01T00:00:01.000000+00:00")
        self.say(new, "user", "baru", "2026-10-02T00:00:01.000000+00:00")
        self.say(new, "assistant", "jawab", "2026-10-02T00:00:02.000000+00:00")
        found = rh.SqliteHabitStore().recent_user_messages("u1")
        self.assertEqual([(r["conversation_id"], r["text"]) for r in found], [(new, "baru"), (old, "lama")])

    def test_windows_limit_conversations_and_messages(self):
        for index in range(rh.WINDOW_CONVERSATIONS + 3):
            cid = self.conversation(f"2026-10-{index + 1:02d}T00:00:00.000000+00:00")
            self.say(cid, "user", f"pesan {index}", f"2026-10-{index + 1:02d}T00:00:01.000000+00:00")
        found = rh.SqliteHabitStore().recent_user_messages("u1")
        self.assertEqual(len(found), rh.WINDOW_CONVERSATIONS)
        self.assertEqual(found[0]["text"], f"pesan {rh.WINDOW_CONVERSATIONS + 2}")
        cid = self.conversation("2026-11-01T00:00:00.000000+00:00")
        for index in range(rh.WINDOW_MESSAGES + 5):
            self.say(cid, "user", f"x{index}", f"2026-11-01T00:{index // 60:02d}:{index % 60:02d}.000000+00:00")
        self.assertEqual(len(rh.SqliteHabitStore().recent_user_messages("u1")), rh.WINDOW_MESSAGES)

    def test_default_store_detects_a_brief_habit_end_to_end(self):
        for index, conversation_at in enumerate(("2026-10-01", "2026-10-02", "2026-10-03")):
            cid = self.conversation(f"{conversation_at}T00:00:00.000000+00:00")
            for turn, text in enumerate(("Jawab singkat saja", "ringkas ya", "apa itu x", "singkat dong")):
                self.say(cid, "user", text, f"{conversation_at}T00:00:{turn + 1:02d}.000000+00:00")
        rh.clear_cache()
        self.addCleanup(rh.clear_cache)
        self.assertTrue(rh.prefers_brief_for_user("u1", memory=FakeMemory()))


_depth_legacy_patch = mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})


def setUpModule():
    # Historical policy assertions remain a rollback contract; rich has its own matrix.
    _depth_legacy_patch.start()


def tearDownModule():
    rh.clear_cache()
    _depth_legacy_patch.stop()


if __name__ == "__main__":
    unittest.main()
