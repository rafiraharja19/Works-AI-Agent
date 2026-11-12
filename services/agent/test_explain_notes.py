"""Tes catatan Explain (Phase 302). Tanpa jaringan.

Jalankan: python -m unittest test_explain_notes (dari Backend/ai)
"""

import json
import os
import unittest
from unittest import mock

import explain_notes as en

P1 = "Rumus kecepatan rata-rata dihitung dari total jarak dibagi total waktu tempuh pada suatu perjalanan."
P2 = "Energi kinetik bergantung pada massa dan kuadrat kecepatan, sehingga perubahan kecil pada kecepatan berdampak besar."
CODE = "```python\nx = 1\n\nprint(x)\n```"
ANSWER = f"## Judul\n\n{P1}\n\n{CODE}\n\n{P2}"
GOOD_BODY = "Alasan pendekatan ini dipilih karena lebih sederhana dan mudah diperiksa ulang."


def note(index, kind="reason", title="Kenapa begini", body=GOOD_BODY):
    return {"block_index": index, "kind": kind, "title": title, "body": body}


class SplitBlocksTests(unittest.TestCase):
    def test_blank_line_separates_and_fence_stays_whole(self):
        blocks = en.split_blocks(ANSWER)
        self.assertEqual(blocks, ["## Judul", P1, CODE, P2])

    def test_unclosed_fence_keeps_rest_in_one_block(self):
        blocks = en.split_blocks("Awal\n\n```py\na\n\nb")
        self.assertEqual(blocks, ["Awal", "```py\na\n\nb"])

    def test_empty(self):
        self.assertEqual(en.split_blocks(""), [])
        self.assertEqual(en.split_blocks(None), [])


class AnchorTests(unittest.TestCase):
    def test_first_ten_words_without_markdown_or_citations(self):
        quote = en.anchor_quote("**Rumus** kecepatan [1] rata-rata `v = s/t` dihitung dari total jarak dibagi total waktu tempuh")
        self.assertEqual(quote, "Rumus kecepatan rata-rata v = s/t dihitung dari total jarak")


class AnchorFenceTests(unittest.TestCase):
    def test_fenced_block_anchor_skips_the_info_string(self):
        quote = en.anchor_quote("```text\nCahaya Matahari\n  v\n[Reaksi Terang]\n```")
        self.assertTrue(quote.startswith("Cahaya Matahari"))
        self.assertNotIn("text", quote.split()[0].lower())


class ParseNotesTests(unittest.TestCase):
    def setUp(self):
        self.blocks = en.split_blocks(ANSWER)  # 0 heading, 1 P1, 2 code, 3 P2

    def test_valid_notes_get_server_anchor_and_ordered_ids(self):
        raw = json.dumps([note(3, "fun_fact"), note(1)])
        notes = en.parse_notes(raw, self.blocks)
        self.assertEqual([n["block_index"] for n in notes], [1, 3])
        self.assertEqual([n["id"] for n in notes], ["n1", "n2"])
        self.assertTrue(notes[0]["anchor_quote"].startswith("Rumus kecepatan rata-rata"))
        self.assertEqual(notes[1]["kind"], "fun_fact")

    def test_code_fence_wrapped_json(self):
        raw = "```json\n" + json.dumps([note(1)]) + "\n```"
        self.assertEqual(len(en.parse_notes(raw, self.blocks)), 1)

    def test_rejects_invalid_items(self):
        bad = [
            note(0),  # heading
            note(9),  # di luar jangkauan
            note(-1),
            note(True),
            note(1, kind="opini"),
            note(1, title=""),
            note(1, title="x" * 61),
            note(1, body="pendek"),
            note(1, body="a" * 801),
            note(1, body="Lihat https://contoh.id untuk detail lengkap penjelasannya."),
            "bukan dict",
            None,
        ]
        self.assertEqual(en.parse_notes(json.dumps(bad), self.blocks), [])

    def test_one_note_per_block_and_max_cap(self):
        blocks = [f"Paragraf nomor {i} " + "isi panjang " * 8 for i in range(10)]
        raw = json.dumps([note(1), note(1, title="Dua")] + [note(i) for i in range(2, 10)])
        notes = en.parse_notes(raw, blocks)
        self.assertEqual(len(notes), en.MAX_NOTES)
        self.assertEqual(len({n["block_index"] for n in notes}), en.MAX_NOTES)

    def test_garbage_returns_empty(self):
        for raw in (None, "", "bukan json", "[belum", '{"a": 1}', "[]"):
            self.assertEqual(en.parse_notes(raw, self.blocks), [])


class EligibilityTests(unittest.TestCase):
    def test_gates(self):
        long_answer = "a" * en.MIN_ANSWER_CHARS
        self.assertTrue(en.eligible(incognito=False, answer=long_answer, route="chat"))
        self.assertFalse(en.eligible(incognito=True, answer=long_answer, route="chat"))
        self.assertFalse(en.eligible(incognito=False, answer=long_answer, route="chat", save_failed=True))
        self.assertFalse(en.eligible(incognito=False, answer=long_answer, route="ask_user_question_resume"))
        self.assertFalse(en.eligible(incognito=False, answer="pendek", route="chat"))

    def test_kill_switch(self):
        with mock.patch.dict(os.environ, {en.FLAG_ENV: "off"}):
            self.assertFalse(en.enabled())
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop(en.FLAG_ENV, None)
            self.assertTrue(en.enabled())


class GenerateNotesTests(unittest.TestCase):
    def test_success_passes_redacted_blocks_to_model(self):
        seen = {}

        def fake_generate(**kwargs):
            seen.update(kwargs)
            return json.dumps([note(1)])

        notes = en.generate_notes("tanya", ANSWER, generate_fn=fake_generate, redact=lambda text: text)
        self.assertEqual(len(notes), 1)
        self.assertIn("[1] " + P1, seen["contents"][0]["text"])
        self.assertEqual(seen["fallback_models"], [])
        self.assertTrue(seen["raise_on_failure"])

    def test_provider_failure_returns_empty(self):
        def boom(**kwargs):
            raise RuntimeError("provider down")

        self.assertEqual(en.generate_notes("q", ANSWER, generate_fn=boom, redact=lambda text: text), [])

    def test_no_eligible_block_skips_model(self):
        called = []
        result = en.generate_notes(
            "q", "Pendek.\n\nJuga pendek.", generate_fn=lambda **kw: called.append(1) or "[]", redact=lambda text: text
        )
        self.assertEqual(result, [])
        self.assertEqual(called, [])


class SaveNotesTests(unittest.TestCase):
    def setUp(self):
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        self.db = db
        self.cid = db.insert("conversations", {})["id"]
        self.mid = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "x"})["id"]

    def test_upserts_with_conflict_key(self):
        self.assertTrue(en.save_notes(self.mid, [{"id": "n1"}]))
        self.assertTrue(en.save_notes(self.mid, [{"id": "n2", "body": "isi \u00e9"}]))
        rows = self.db.rows("SELECT * FROM message_explain_notes")
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]["message_id"], rows[0]["notes"]), (self.mid, [{"id": "n2", "body": "isi \u00e9"}]))

    def test_failure_is_swallowed_and_empty_skips(self):
        self.assertFalse(en.save_notes("pesan-tidak-ada", [{"id": "n1"}]))  # FK ke messages gagal -> fail-open
        self.assertFalse(en.save_notes(self.mid, []))
        self.assertFalse(en.save_notes("", [{"id": "n1"}]))
        self.assertEqual(self.db.scalar("SELECT count(*) FROM message_explain_notes"), 0)

    def test_oversized_notes_are_rejected_without_raising(self):
        self.assertFalse(en.save_notes(self.mid, [{"body": "x" * 270000}]))

    def test_column_limit_is_256kb(self):
        self.assertTrue(en.save_notes(self.mid, [{"body": "x" * 100000}]))  # di atas 64 KB lama

    def test_notes_disappear_with_their_message(self):
        en.save_notes(self.mid, [{"id": "n1"}])
        self.db.execute("DELETE FROM messages WHERE id = ?", (self.mid,))
        self.assertEqual(self.db.scalar("SELECT count(*) FROM message_explain_notes"), 0)


class EmphasisAndMathTests(unittest.TestCase):
    blocks = en.split_blocks(ANSWER)

    def test_limit_is_800_characters(self):
        self.assertEqual(len(en.parse_notes(json.dumps([note(1, body="a" * 800)]), self.blocks)), 1)
        self.assertEqual(en.MAX_BODY_CHARS, 800)

    def test_prompt_keeps_cards_short_for_one_list(self):
        prompt = en.build_prompt("Jelaskan", self.blocks)
        self.assertIn("SATU daftar", prompt)
        self.assertIn("450 karakter", prompt)

    def test_prompt_asks_for_math_in_latex_and_tiered_emphasis(self):
        prompt = en.build_prompt("Jelaskan", self.blocks)
        for needle in ("LaTeX", "**tebal**", "*miring*", "***tebal-miring***", "TEKS POLOS", "tanpa heading"):
            self.assertIn(needle, prompt)
        self.assertIn("$\\sin(2\\theta)$", prompt)
        self.assertNotIn("tanpa markdown berat", prompt)

    def test_title_is_plain_text(self):
        self.assertEqual(en.clean_title("Mengapa **Sudut** `45` $x$ Spesial?"), "Mengapa Sudut 45 x Spesial?")
        raw = json.dumps([note(1, title="**Judul** dengan $rumus$")])
        self.assertEqual(en.parse_notes(raw, self.blocks)[0]["title"], "Judul dengan rumus")

    def test_body_keeps_emphasis_and_inline_math(self):
        body = "Fungsi $\\sin(2\\theta)$ maksimum **1** saat sudut *45 derajat*, ***kesimpulannya jelas***."
        notes = en.parse_notes(json.dumps([note(1, body=body)]), self.blocks)
        self.assertEqual(notes[0]["body"], body)

    def test_unbalanced_markup_is_removed(self):
        self.assertEqual(en.clean_body("Harga $5 dan **tebal** biasa saja ya."), "Harga 5 dan **tebal** biasa saja ya.")
        self.assertEqual(en.clean_body("Satu * bintang nyasar di sini saja."), "Satu bintang nyasar di sini saja.")
        self.assertEqual(en.clean_body("Kode `x tanpa penutup dan **tebal**"), "Kode x tanpa penutup dan **tebal**")
        self.assertEqual(en.clean_body("# Judul bocor lalu isi kartu"), "Judul bocor lalu isi kartu")
        # bintang di dalam rumus tidak dihitung sebagai penanda
        self.assertEqual(en.clean_body("Perkalian $a * b$ dan **tebal** ya."), "Perkalian $a * b$ dan **tebal** ya.")


class LatexEscapeRepairTests(unittest.TestCase):
    blocks = en.split_blocks(ANSWER)

    def test_single_backslash_latex_inside_json_is_kept_literally(self):
        # keluaran nyata Gemini: LaTeX dengan satu backslash di dalam string JSON ("\sin", "\theta" -> bukan tab)
        raw = '[{"block_index": 1, "kind": "reason", "title": "Sudut", "body": "Fungsi $\\sin(2\\theta)$ maksimum saat $\\theta = 45^\\circ$ dengan $\\frac{a}{b}$ benar."}]'
        notes = en.parse_notes(raw, self.blocks)
        self.assertEqual(len(notes), 1)
        self.assertEqual(notes[0]["body"], "Fungsi $\\sin(2\\theta)$ maksimum saat $\\theta = 45^\\circ$ dengan $\\frac{a}{b}$ benar.")
        self.assertNotIn("\t", notes[0]["body"])
        self.assertNotIn("\x0c", notes[0]["body"])

    def test_properly_escaped_json_is_left_alone(self):
        raw = json.dumps([note(1, body="Fungsi $\\sin(2\\theta)$ sudah di-escape dengan benar oleh JSON.")])
        notes = en.parse_notes(raw, self.blocks)
        self.assertEqual(notes[0]["body"], "Fungsi $\\sin(2\\theta)$ sudah di-escape dengan benar oleh JSON.")

    def test_valid_json_escapes_survive(self):
        text = '{"a": "baris\\n baru \\"kutip\\" \\\\ garis \\u00e9 \\/ miring"}'
        self.assertEqual(json.loads(en.repair_latex_escapes(text))["a"], "baris\n baru \"kutip\" \\ garis é / miring")
        # \n diikuti huruf dianggap LaTeX (\neq), bukan newline
        self.assertEqual(json.loads(en.repair_latex_escapes('{"a": "x \\neq y"}'))["a"], "x \\neq y")


class StripCalcMarkupTests(unittest.TestCase):
    def test_calc_fence_tokens_and_value_tokens_are_removed(self):
        answer = (
            "Energinya [[val:ek|9 J]] dan momentum [[val:p]] hasilnya.\n\n[[calc:e1,e2]]\n\n"
            "Penutup yang cukup panjang untuk menjadi blok sendiri.\n\n```calc\n{\"variables\":[{\"id\":\"m\"}]}\n```"
        )
        cleaned = en.strip_calc_markup(answer)
        self.assertEqual(cleaned, "Energinya 9 J dan momentum  hasilnya.\n\nPenutup yang cukup panjang untuk menjadi blok sendiri.")
        self.assertNotIn("calc", cleaned)

    def test_plain_answers_and_other_fences_are_untouched(self):
        self.assertEqual(en.strip_calc_markup(ANSWER), ANSWER.strip())
        self.assertEqual(en.strip_calc_markup(""), "")


class SingleNoteTests(unittest.TestCase):
    def test_parse_single_validates(self):
        good = json.dumps({"kind": "reason", "title": "Judul", "body": GOOD_BODY})
        self.assertEqual(en.parse_single(f"```json\n{good}\n```"),{"title": "Judul", "body": GOOD_BODY, "kind": "reason"})
        for bad in (None, "", "bukan json", '{"kind": "x", "title": "t", "body": "%s"}' % GOOD_BODY, '{"kind": "reason", "title": "t", "body": "pendek"}'):
            self.assertIsNone(en.parse_single(bad))

    def test_normalize_old_and_new_shapes(self):
        old = en.normalize_note({"id": "n1", "kind": "reason", "title": "T", "body": "B"})
        self.assertEqual((old["origin"], old["current"], len(old["versions"])), ("auto", 0, 1))
        new = en.normalize_note({"id": "n2", "versions": [{"title": "A", "body": "a", "kind": "context"}, {"title": "B", "body": "b", "kind": "reason"}], "current": 0})
        self.assertEqual((new["title"], new["kind"]), ("A", "context"))


if __name__ == "__main__":
    unittest.main()
