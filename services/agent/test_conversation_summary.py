"""Tes ringkasan percakapan + jendela konteks adaptif + API memory (Phase 9). Tanpa jaringan/DB.

Jalankan: python -m unittest test_conversation_summary (dari Backend/ai)
"""

import os
import unittest
from unittest import mock

import context_manager
from account_memory import AccountMemory
from conversation_summary import (
    check_retention,
    check_structure,
    protected_items,
    refresh_summary,
    should_summarize,
    unsummarized_outside_window,
    update_summary,
)
from fastapi import HTTPException
from memory_routes import PreferenceUndo, handle_delete, handle_list, handle_undo, handle_update
from test_account_memory import FakeStore, USER_A, USER_B

# Korpus konteks panjang sintetis: keputusan, angka, dan hal yang belum diketahui tersebar di banyak turn.
CORPUS = [
    {"role": "user", "text": "Kita rencanakan peluncuran aplikasi kasir untuk warung kopi. Anggaran awal Rp 45.000.000.", "created_at": "2026-09-01T01:00:00Z"},
    {"role": "assistant", "text": "Baik. Komponen utama: aplikasi kasir, printer struk, dan tablet.", "created_at": "2026-09-01T01:01:00Z"},
    {"role": "user", "text": "Kami sepakat memakai printer thermal 58mm dari vendor Alfa. Harga per unit Rp 1.250.000.", "created_at": "2026-09-01T01:02:00Z"},
    {"role": "assistant", "text": "Dicatat. Total 4 printer = Rp 5.000.000.", "created_at": "2026-09-01T01:03:00Z"},
    {"role": "user", "text": "Belum diputuskan apakah tablet dibeli baru atau bekas. Tenggat keputusan belum ditentukan.", "created_at": "2026-09-01T01:04:00Z"},
    {"role": "assistant", "text": "Baik, itu tetap terbuka. Ada file penawaran vendor_alfa.pdf sebagai referensi.", "created_at": "2026-09-01T01:05:00Z"},
    {"role": "user", "text": "Diputuskan peluncuran tanggal 15 Oktober 2026 di dua cabang.", "created_at": "2026-09-01T01:06:00Z"},
    {"role": "assistant", "text": "Siap, jadwal peluncuran 15 Oktober 2026 untuk dua cabang.", "created_at": "2026-09-01T01:07:00Z"},
]
GOOD_SUMMARY = """Keputusan:
- Memakai printer thermal 58mm dari vendor Alfa, Rp 1.250.000 per unit (4 unit = Rp 5.000.000).
- Peluncuran 15 Oktober 2026 di dua cabang.
Fakta:
- Aplikasi kasir untuk warung kopi, anggaran awal Rp 45.000.000; komponen: aplikasi, printer struk, tablet.
Belum diketahui:
- Belum diputuskan apakah tablet dibeli baru atau bekas; tenggat keputusan belum ditentukan.
Referensi:
- vendor_alfa.pdf (penawaran vendor); turn 3 dan 7."""
LOSSY_SUMMARY = """Keputusan:
- Aplikasi kasir akan diluncurkan.
Fakta:
- Ada printer dan tablet, anggaran cukup.
Belum diketahui:
- Tidak ada.
Referensi:
- Tidak ada."""


class RetentionTests(unittest.TestCase):
    def test_protected_items_capture_decisions_and_unknowns(self):
        items = " ".join(protected_items(CORPUS))
        self.assertIn("printer thermal 58mm", items)
        self.assertIn("Belum diputuskan apakah tablet", items)
        self.assertIn("15 Oktober 2026", items)

    def test_good_summary_keeps_every_material_item(self):
        self.assertTrue(check_retention(GOOD_SUMMARY, CORPUS).ok)
        self.assertEqual(check_structure(GOOD_SUMMARY), [])

    def test_lossy_summary_is_caught(self):
        report = check_retention(LOSSY_SUMMARY, CORPUS)
        self.assertFalse(report.ok)
        self.assertGreaterEqual(len(report.missing), 2)

    def test_changed_number_is_caught(self):
        altered = GOOD_SUMMARY.replace("15 Oktober 2026", "25 Oktober 2026")
        self.assertFalse(check_retention(altered, CORPUS).ok)

    def test_structure_requires_all_sections_and_limit(self):
        self.assertIn("bagian 'Belum diketahui' tidak ada", check_structure("Keputusan:\nFakta:\nReferensi:"))
        self.assertIn("kosong", check_structure("  "))
        self.assertIn("melebihi batas panjang", check_structure(GOOD_SUMMARY + "x" * 4000))


class UpdateTests(unittest.TestCase):
    def test_good_generation_replaces_the_summary(self):
        outcome = update_summary("lama", CORPUS, lambda prompt: GOOD_SUMMARY)
        self.assertTrue(outcome.updated)
        self.assertEqual(outcome.summary, GOOD_SUMMARY)

    def test_prompt_is_incremental_and_forbids_changing_facts(self):
        seen = []
        update_summary("RINGKASAN LAMA", CORPUS, lambda prompt: seen.append(prompt) or GOOD_SUMMARY)
        self.assertIn("RINGKASAN LAMA", seen[0])
        self.assertIn("jangan mengubah, membalik, atau menambah fakta", seen[0])
        self.assertIn("Belum diketahui", seen[0])

    def test_lossy_generation_keeps_the_previous_summary_after_one_retry(self):
        calls = []
        outcome = update_summary("SUMMARY LAMA", CORPUS, lambda prompt: calls.append(prompt) or LOSSY_SUMMARY)
        self.assertFalse(outcome.updated)
        self.assertEqual(outcome.summary, "SUMMARY LAMA")
        self.assertEqual(len(calls), 2)
        self.assertIn("PERBAIKAN", calls[1])
        self.assertGreater(outcome.retention_missing, 0)

    def test_retry_can_recover(self):
        answers = iter([LOSSY_SUMMARY, GOOD_SUMMARY])
        outcome = update_summary(None, CORPUS, lambda prompt: next(answers))
        self.assertTrue(outcome.updated)

    def test_model_failure_keeps_previous_and_secrets_are_redacted_in_prompt(self):
        seen = []
        turns = [{"role": "user", "text": "kata sandi saya hunter2", "created_at": "x"}]
        outcome = update_summary("LAMA", turns, lambda p: seen.append(p) or None, redact=lambda t: t.replace("hunter2", "[REDACTED]"))
        self.assertFalse(outcome.updated)
        self.assertNotIn("hunter2", seen[0])


class TriggerTests(unittest.TestCase):
    def messages(self, n, size=400):
        return [{"role": "user", "text": "x" * size, "created_at": f"2026-09-01T00:{i:02d}:00Z"} for i in range(n)]

    def test_pending_excludes_window_and_already_summarised(self):
        msgs = self.messages(20)
        pending = unsummarized_outside_window(msgs, 6, "2026-09-01T00:09:00Z")
        self.assertEqual(len(pending), 4)  # indeks 10..13
        self.assertEqual(pending[0]["created_at"], "2026-09-01T00:10:00Z")

    def test_short_conversations_are_never_summarised(self):
        self.assertFalse(should_summarize(self.messages(3)))
        self.assertFalse(should_summarize(self.messages(8, size=20)))
        self.assertTrue(should_summarize(self.messages(8, size=600)))

    def test_flag_off(self):
        with mock.patch.dict(os.environ, {"AI_CONVERSATION_SUMMARY": "off"}):
            self.assertFalse(should_summarize(self.messages(20)))

    def test_refresh_saves_summary_and_upto(self):
        msgs = [{**m} for m in CORPUS] * 1
        long_msgs = [{"role": "user" if i % 2 == 0 else "assistant", "text": ("Keputusan tetap. " + "isi " * 80), "created_at": f"2026-09-02T00:{i:02d}:00Z"} for i in range(30)]
        saved = {}
        with mock.patch("context_manager.history_token_budget", return_value=1000):
            outcome = refresh_summary(
                "conv-1", "user-1", None, None,
                fetch_fn=lambda cid, limit: long_msgs,
                save_fn=lambda cid, uid, summary, upto: saved.update(cid=cid, uid=uid, summary=summary, upto=upto),
                generate_fn=lambda prompt: "Keputusan:\n- Keputusan tetap isi.\nFakta:\n- isi\nBelum diketahui:\n- tidak ada\nReferensi:\n- turn 1",
            )
        self.assertTrue(outcome.updated)
        self.assertEqual(saved["cid"], "conv-1")
        self.assertEqual(saved["uid"], "user-1")
        self.assertLess(saved["upto"], long_msgs[-1]["created_at"])  # jendela recent tidak ikut terangkum
        self.assertTrue(msgs)

    def test_refresh_does_nothing_when_not_needed(self):
        called = []
        outcome = refresh_summary("c", "u", None, None, fetch_fn=lambda cid, limit: CORPUS[:4], save_fn=lambda *a: called.append(a), generate_fn=lambda p: called.append(p))
        self.assertIsNone(outcome)
        self.assertEqual(called, [])


class AdaptiveWindowTests(unittest.TestCase):
    def turns(self, n, size):
        return [{"role": "user", "text": "y" * size} for _ in range(n)]

    def test_small_turns_extend_beyond_the_old_six_message_window(self):
        chosen = context_manager.select_recent_turns(self.turns(30, 100), budget_tokens=6000)
        self.assertGreater(len(chosen), 6)
        self.assertEqual(len(chosen), 30)

    def test_budget_caps_large_turns_but_keeps_minimum_recent(self):
        chosen = context_manager.select_recent_turns(self.turns(30, 4000), budget_tokens=2000)
        self.assertEqual(len(chosen), context_manager.MIN_RECENT_TURNS)

    def test_most_recent_turns_are_kept_in_order(self):
        history = [{"role": "user", "text": f"pesan {i}"} for i in range(50)]
        chosen = context_manager.select_recent_turns(history, budget_tokens=60)
        self.assertEqual(chosen[-1]["text"], "pesan 49")
        self.assertEqual([t["text"] for t in chosen], sorted((t["text"] for t in chosen), key=lambda s: int(s.split()[1])))

    def test_build_context_uses_adaptive_window_and_legacy_flag(self):
        history = self.turns(20, 100)
        self.assertEqual(len(context_manager.build_context("x", history).recent_history), 20)
        with mock.patch.dict(os.environ, {"AI_CONTEXT_BUDGET": "legacy"}):
            self.assertEqual(len(context_manager.build_context("x", history).recent_history), 6)

    def test_empty_history(self):
        self.assertEqual(context_manager.select_recent_turns([]), [])


class MemoryRoutesTests(unittest.TestCase):
    def setUp(self):
        self.memory = AccountMemory(FakeStore())

    def test_crud_flow_and_key_catalog(self):
        self.assertEqual(handle_list(self.memory, USER_A)["preferences"], [])
        self.assertTrue(any(k["key"] == "tone" for k in handle_list(self.memory, USER_A)["allowed_keys"]))
        handle_update(self.memory, USER_A, "tone", "formal")
        self.assertEqual(handle_list(self.memory, USER_A)["preferences"][0]["value"], "formal")
        self.assertEqual(handle_delete(self.memory, USER_A, "tone"), {"deleted": True, "key": "tone"})

    def test_error_mapping(self):
        with self.assertRaises(HTTPException) as bad:
            handle_update(self.memory, USER_A, "unknown_key", "x")
        self.assertEqual(bad.exception.status_code, 400)
        with self.assertRaises(HTTPException) as missing:
            handle_delete(self.memory, USER_A, "tone")
        self.assertEqual(missing.exception.status_code, 404)

    def test_undo_conflict_is_409_and_success_paths(self):
        [saved] = self.memory.auto_save(USER_A, "Mulai sekarang jawab singkat")
        result = handle_undo(self.memory, USER_A, saved.key, PreferenceUndo(expected_version=saved.version, previous_value=None))
        self.assertTrue(result["removed"])
        [saved] = self.memory.auto_save(USER_A, "Mulai sekarang jawab singkat")
        handle_update(self.memory, USER_A, "response_length", "standard")
        with self.assertRaises(HTTPException) as conflict:
            handle_undo(self.memory, USER_A, saved.key, PreferenceUndo(expected_version=saved.version))
        self.assertEqual(conflict.exception.status_code, 409)

    def test_user_b_cannot_touch_user_a(self):
        handle_update(self.memory, USER_A, "tone", "formal")
        self.assertEqual(handle_list(self.memory, USER_B)["preferences"], [])
        with self.assertRaises(HTTPException):
            handle_delete(self.memory, USER_B, "tone")
        self.assertEqual(self.memory.active_values(USER_A), {"tone": "formal"})

    def test_flag_off_blocks_writes_but_not_deletes(self):
        handle_update(self.memory, USER_A, "tone", "formal")
        with mock.patch.dict(os.environ, {"AI_ACCOUNT_MEMORY": "off"}):
            self.assertFalse(handle_list(self.memory, USER_A)["enabled"])
            with self.assertRaises(HTTPException) as blocked:
                handle_update(self.memory, USER_A, "tone", "casual")
            self.assertEqual(blocked.exception.status_code, 503)
            self.assertTrue(handle_delete(self.memory, USER_A, "tone")["deleted"])


if __name__ == "__main__":
    unittest.main()
