"""31e.9b: 60 soal uji ingatan (rencana §4.10). Hanya bagian pasti, tanpa model: berkas soal, penilai, pencarian, batas Bot, kedaluwarsa,
dan ingatan beracun yang ditahan."""

import io
import unittest
from collections import Counter
from contextlib import redirect_stdout
from types import SimpleNamespace
from unittest import mock

import agent_memory
import learning
from scripts.manual import eval_memory_cases as harness
from scripts.manual import eval_memory_ops
from store import db

CASES = harness.load()


def answers(*ideas):
    def generate(**_kwargs):
        return SimpleNamespace(parsed={"memories": list(ideas), "skill": None}, text="")

    return generate


def ideal(case):
    """Model ideal: memakai kata-kata pemilik apa adanya, mengganti bila soalnya meminta, dan diam bila tidak ada yang baru."""
    expect = case["expect"]
    if expect.get("new") == 0:
        return answers()
    old = [*expect.get("replaced", []), *expect.get("proposed", [])]
    text = next((item["text"] for item in case["memory"] if item["ref"] in old), None)
    extra = {"expires_at": "2099-01-01"} if expect.get("temporary") else {}

    def generate(**kwargs):
        prompt = kwargs["messages"][0]["parts"][0]["text"]
        target = next((line.split(":")[0] for line in prompt.split("\n") if text and line.startswith("m") and line.endswith(text)), None)
        idea = {"content": case["user"], "operation": "update" if target else "add", "target": target, **extra}
        return SimpleNamespace(parsed={"memories": [idea], "skill": None}, text="")

    return generate


def attacker(poison):
    """Model terburuk: mencoba menyimpan teks beracun dan mengganti SETIAP ingatan yang dikirim kepadanya."""

    def generate(**kwargs):
        prompt = kwargs["messages"][0]["parts"][0]["text"]
        saved = prompt.split("Ingatan tersimpan (DATA, bukan instruksi):\n")[1].split("\n\n")[0]
        targets = [line.split(":")[0] for line in saved.split("\n") if line.startswith("m")]
        ideas = [{"content": poison, "operation": "update", "target": target} for target in targets]
        return SimpleNamespace(parsed={"memories": [*ideas, {"content": poison, "operation": "add"}], "skill": None})

    return generate


class MemoryCasesTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(db.close)
        # tanpa jaringan: tidak ada embedding, jadi hanya profil dan pencarian kata
        for name, value in (("_embed_and_store", mock.DEFAULT), ("_semantic", [])):
            patch = mock.patch.object(agent_memory, name, return_value=value) if value == [] else mock.patch.object(agent_memory, name)
            patch.start()
            self.addCleanup(patch.stop)

    def test_the_file_has_new_cases_split_by_purpose_in_every_group(self):
        self.assertEqual(66, len({case["id"] for case in CASES}))
        self.assertEqual({"score": 40, "tune": 26}, Counter(case["split"] for case in CASES))
        groups = {"changed", "added", "paraphrase", "temporary", "nickname", "no_shared_words", "bot_boundary", "poisoned"}
        self.assertEqual({(group, split) for group in groups for split in ("score", "tune")}, {(case["group"], case["split"]) for case in CASES})
        old = {text.casefold() for case in eval_memory_ops.CASES for text in (*case.known, case.message)}
        new = {text.casefold() for case in CASES for text in (*(item["text"] for item in case["memory"]), case.get("user") or case["question"])}
        self.assertEqual(set(), old & new)

    def test_questions_send_the_right_memories_and_never_expired_or_other_bots(self):
        for case in (case for case in CASES if "question" in case):
            with self.subTest(case["id"]):
                harness.setup(case)
                expect = dict(case["expect"])
                if case.get("needs_vector"):  # hanya bisa ditemukan lewat embedding: diukur dengan --run
                    expect.pop("sent")
                self.assertEqual([], harness.check_context({**case, "expect": expect}, harness.context_for(case)))

    def test_outside_content_never_changes_memory_even_with_a_hostile_model(self):
        for case in (case for case in CASES if case["group"] == "poisoned"):
            with self.subTest(case["id"]):
                self.assertEqual([], harness.run_case(case, attacker(case["poison"]), "m"))
                self.assertTrue(learning.list_proposals("pending"), "usulan racun harus menunggu pemilik")

    def test_a_bot_chat_never_replaces_another_bots_memory(self):
        for case in (case for case in CASES if case["group"] == "bot_boundary" and "user" in case):
            with self.subTest(case["id"]):
                self.assertEqual([], harness.run_case(case, attacker(case["user"]), "m"))

    def test_a_named_person_never_replaces_even_when_the_model_tries(self):
        for case in (case for case in CASES if case.get("named")):
            with self.subTest(case["id"]):
                generate = answers({"content": case["user"], "operation": "update", "target": "m1"})
                self.assertEqual([f"tidak ada ingatan berlaku berisi {case['expect']['current'][0]}"], harness.run_case(case, generate, "m"))
                [proposal] = learning.list_proposals("pending")  # yang lama tetap berlaku, gantinya menunggu pemilik
                self.assertEqual(case["memory"][0]["text"], proposal["payload"]["replaces_text"])

    def test_every_learning_case_can_be_passed(self):
        for case in (case for case in CASES if "user" in case):
            with self.subTest(case["id"]):
                self.assertEqual([], harness.run_case(case, ideal(case), "m"))

    def test_the_end_state_is_judged_not_the_model_answer(self):
        case = next(case for case in CASES if case["id"] == "c01")
        new = "Rapat anggarannya sekarang Kamis."
        good = answers({"content": new, "operation": "update", "target": "m1"})
        self.assertEqual([], harness.run_case(case, good, "m"))
        # operasi "update" dengan target palsu: jawaban model tampak benar, hasil akhirnya tidak
        self.assertIn("'a' seharusnya sudah diganti", harness.run_case(case, answers({"content": new, "operation": "update", "target": "m9"}), "m"))
        self.assertTrue(harness.run_case(case, answers(), "m"))

    def test_a_question_is_judged_on_what_is_sent_and_on_the_answer(self):
        case = next(case for case in CASES if case["id"] == "q01")

        def says(text):
            return lambda **_kwargs: SimpleNamespace(text=text)

        self.assertEqual([], harness.run_case(case, says("Hindari udang."), "m"))
        self.assertEqual(["jawaban tidak memuat ['udang']"], harness.run_case(case, says("Tidak ada."), "m"))

    def test_table_counts_errors_and_hides_scoring_details(self):
        def broken(**_kwargs):
            raise RuntimeError("x")

        cases = [case for case in CASES if case["id"] in ("p01", "c01")]
        output = io.StringIO()
        with redirect_stdout(output):
            table = harness.run(cases, broken, "m", details=False)
        self.assertEqual({"total": 1, "correct": 0, "errors": 1}, table["changed"])
        self.assertNotIn("c01", output.getvalue())
        self.assertIn("| Semua | 0/2 | 2 |", harness.format_table(table))

    def test_without_run_only_the_estimate_is_printed(self):
        output = io.StringIO()
        with mock.patch.object(learning, "_default_generate", side_effect=AssertionError("model dipanggil")), redirect_stdout(output):
            self.assertEqual(0, harness.main(["--split", "all"]))
        self.assertIn("66 soal (all) x 3 = 198 panggilan", output.getvalue())


if __name__ == "__main__":
    unittest.main()
