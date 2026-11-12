"""Fase 21.5 (belajar): kuota hanya terpakai setelah model sukses (A10/AB-07-08); tinjauan kebiasaan memproses antrean batch demi batch (A4/AB-07-06)."""

import unittest
from types import SimpleNamespace

import learning
import learning_habits
import learning_quota
import test_learning_habits as base
from store import db


class QuotaOnlyAfterSuccessTests(base.HabitCase):
    def test_habit_model_failure_does_not_spend_quota(self):
        self.user_messages(learning_habits.MIN_NEW_MESSAGES)
        self.answer = RuntimeError("model down")
        learning_habits.run(generate=self.generate)
        self.assertEqual(learning_quota.used_today(), 0)

    def test_habit_success_spends_exactly_one(self):
        self.user_messages(learning_habits.MIN_NEW_MESSAGES)
        learning_habits.run(generate=self.generate)
        self.assertEqual(learning_quota.used_today(), 1)

    def test_a_capped_quota_blocks_before_calling_the_model_and_failures_never_consume(self):
        learning_quota.set_limit(1)
        self.assertTrue(learning_quota.check())
        learning_quota.record()
        self.assertFalse(learning_quota.check())
        self.assertEqual(learning_quota.used_today(), 1)
        self.user_messages(learning_habits.MIN_NEW_MESSAGES)
        self.assertEqual(learning_habits.run(generate=self.generate), [])
        self.assertEqual(self.calls, [])

    def test_review_after_turn_failure_does_not_spend_quota_and_success_does(self):
        trace = [("write_file", True), ("run_shell", True)]
        failing = mock_generate(RuntimeError("x"))
        learning.review_after_turn("tolong kerjakan", "selesai", trace, [], "c1", generate=failing)
        self.assertEqual(learning_quota.used_today(), 0)
        ok = mock_generate(SimpleNamespace(parsed={"memories": [], "skill": None}))
        learning.review_after_turn("tolong kerjakan", "selesai", trace, [], "c1", generate=ok)
        self.assertEqual(learning_quota.used_today(), 1)


def mock_generate(outcome):
    def generate(**kwargs):
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    return generate


class BatchQueueTests(base.HabitCase):
    def test_55_queued_messages_are_all_reviewed_over_two_runs_oldest_first(self):
        self.user_messages(55)
        first = learning_habits.new_user_messages()
        self.assertEqual(len(first), learning_habits.SAMPLE_MESSAGES)
        self.assertTrue(first[0]["content"].endswith(" 1"))  # yang tertua dulu, bukan 40 terakhir
        learning_habits.run(generate=self.generate)
        self.assertEqual(learning_habits.count_new(), 15)  # 15 sisanya tetap menunggu, tidak hilang
        self.assertIn(" 41", learning_habits.new_user_messages()[0]["content"])
        learning_habits.run(generate=self.generate)  # sisa 15 >= MIN_NEW_MESSAGES
        self.assertEqual(learning_habits.count_new(), 0)

    def test_unparsed_result_does_not_drop_the_messages_until_the_retry_budget_is_spent(self):
        self.user_messages(12)
        self.answer = None
        for _ in range(learning_habits.MAX_UNPARSED_RETRIES - 1):
            learning_habits.run(generate=self.generate)
            self.assertEqual(learning_habits.count_new(), 12)  # belum maju: dicoba lagi lain kali
        learning_habits.run(generate=self.generate)  # jatah habis: dilepas agar tidak mengulang selamanya
        self.assertEqual(learning_habits.count_new(), 0)
        self.assertEqual(learning_habits._state().get("unparsed", 0), 0)

    def test_a_raising_model_never_advances_the_marker(self):
        self.user_messages(12)
        self.answer = RuntimeError("down")
        learning_habits.run(generate=self.generate)
        self.assertEqual(learning_habits.count_new(), 12)

    def test_success_resets_the_failure_counter(self):
        self.user_messages(12)
        self.answer = None
        learning_habits.run(generate=self.generate)
        self.assertEqual(learning_habits._state().get("unparsed"), 1)
        self.answer = base.IDEAS
        learning_habits.run(generate=self.generate)
        self.assertEqual(learning_habits._state().get("unparsed", 0), 0)


if __name__ == "__main__":
    unittest.main()
