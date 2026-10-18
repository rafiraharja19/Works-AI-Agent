"""Phase 290: perbaikan deterministik diagram ASCII + buffer stream blok ```text."""

import json
import unittest
from pathlib import Path

import ascii_repair as ar

CORPUS = json.loads((Path(__file__).resolve().parent / "evaluation" / "fixtures" / "ascii_diagrams.json").read_text(encoding="utf-8"))


def lines_of(text: str) -> list[str]:
    return text.split("\n")


def links(text: str) -> int:
    return ar._links([ar._cells(line) for line in lines_of(text)])


def block(*rows: str) -> str:
    return "\n".join(rows)


class CorpusPropertyTests(unittest.TestCase):
    """61 diagram nyata dari probe 280A-288: properti wajib berlaku untuk setiap blok."""

    def test_corpus_is_large_enough(self) -> None:
        self.assertGreaterEqual(len(CORPUS), 30)

    def test_properties_hold_for_every_real_diagram(self) -> None:
        for case in CORPUS:
            with self.subTest(case["id"]):
                body = case["body"]
                normalized = [line.rstrip() for line in body.expandtabs(ar.TAB_SIZE).translate(ar._GLYPH_TABLE).split("\n")]
                repaired = ar.repair_block(body).text
                self.assertEqual(ar.repair_block(repaired).text, repaired, "idempoten")
                self.assertLessEqual(ar._max_width(lines_of(repaired)), ar._max_width(normalized), "lebar maksimum tidak naik")
                self.assertEqual(ar._signature(lines_of(repaired)), ar._signature(normalized), "label/urutan/arah panah tetap")
                self.assertGreaterEqual(links(repaired), links("\n".join(normalized)), "sambungan vertikal tidak berkurang")
                before, after = ar.measure_block(body), ar.measure_block(repaired)
                self.assertLessEqual(after["misaligned_rows"], before["misaligned_rows"])
                self.assertEqual(after["mappable_glyphs"], 0)
                self.assertEqual(after["tabs"], 0)

    def test_corpus_misalignment_mostly_fixed(self) -> None:
        before = sum(ar.measure_block(case["body"])["misaligned_rows"] for case in CORPUS)
        after = sum(ar.measure_block(ar.repair_block(case["body"]).text)["misaligned_rows"] for case in CORPUS)
        self.assertGreaterEqual(before, 10)
        self.assertLessEqual(after, before // 5)


class BoxAlignmentTests(unittest.TestCase):
    def test_overflowing_row_loses_padding_and_neighbour_box_follows(self) -> None:
        # probe-03: isi baris lebih lebar 1 kolom dari tepi atas; kotak di kanannya ikut bergeser.
        body = block(
            "┌──────▼──────┐      ┌──────────┐",
            "│ Panggil diri │      │ Berhenti │",
            "│ sendiri      │      │ & kembali│",
            "└──────┬──────┘      └──────────┘",
        )
        self.assertEqual(ar.repair_block(body).text, block(
            "┌──────▼──────┐      ┌──────────┐",
            "│ Panggil diri│      │ Berhenti │",
            "│ sendiri     │      │ & kembali│",
            "└──────┬──────┘      └──────────┘",
        ))

    def test_box_widened_when_text_does_not_fit(self) -> None:
        # probe-04: "5. Penyesuaian" lebih panjang dari kotak -> kotak dilebarkan, kotak kanan tetap rapi.
        body = block(
            "┌──────────────┐      ┌──────────────┐",
            "│ 6. Laporan   │ <--  │ 5. Penyesuaian │ <--  │ x │",
            "│    Keuangan  │      │    & Tutup   │",
            "└──────────────┘      └──────────────┘",
        )
        repaired = ar.repair_block(body).text
        self.assertEqual(lines_of(repaired)[0], "┌──────────────┐      ┌────────────────┐")
        self.assertEqual(lines_of(repaired)[2], "│    Keuangan  │      │    & Tutup     │")
        self.assertEqual(lines_of(repaired)[3], "└──────────────┘      └────────────────┘")
        self.assertEqual(ar.measure_block(repaired)["misaligned_rows"], 0)

    def test_left_border_after_long_arrow_is_realigned(self) -> None:
        # probe-06: panah panjang mendorong batas kiri kotak kanan 2 kolom; garis panah dipendekkan, kepala panah tetap.
        body = block(
            "┌──────┐        ┌──────┐",
            "│  A   │ ────────►│  B   │",
            "└──────┘        └──────┘",
        )
        self.assertEqual(ar.repair_block(body).text, block(
            "┌──────┐        ┌──────┐",
            "│  A   │ ──────►│  B   │",
            "└──────┘        └──────┘",
        ))

    def test_short_top_edge_is_extended_to_majority(self) -> None:
        body = block("┌─────┐", "│ Klien │", "│ Web   │", "└───────┘")
        self.assertEqual(ar.repair_block(body).text, block("┌───────┐", "│ Klien │", "│ Web   │", "└───────┘"))

    def test_junction_on_bottom_edge_keeps_its_connector(self) -> None:
        body = block("┌────────┐", "│ Masuk lagi│", "└───┬────┘", "    │", "    ▼")
        repaired = ar.repair_block(body).text
        self.assertEqual(lines_of(repaired), ["┌───────────┐", "│ Masuk lagi│", "└───┬───────┘", "    │", "    ▼"])
        self.assertGreaterEqual(links(repaired), links(body))

    def test_plus_style_box(self) -> None:
        body = block("+-------+", "| Data   |", "+-------+")
        self.assertEqual(ar.repair_block(body).text, block("+-------+", "| Data  |", "+-------+"))

    def test_double_line_box(self) -> None:
        body = block("╔═══════╗", "║ Inti    ║", "╚═══════╝")
        self.assertEqual(ar.repair_block(body).text, block("╔═══════╗", "║ Inti  ║", "╚═══════╝"))

    def test_wide_characters_count_two_columns(self) -> None:
        aligned = block("┌──────┐", "│ 中文 │", "└──────┘")
        self.assertEqual(ar.repair_block(aligned).text, aligned)
        broken = block("┌──────┐", "│ 中文   │", "└──────┘")
        self.assertEqual(ar.repair_block(broken).text, aligned)

    def test_unfixable_overflow_is_left_alone(self) -> None:
        # probe-11: isi menempel batas dan celah antar kotak sudah dipersempit -> melebarkan akan merusak kotak tetangga.
        case = next(c for c in CORPUS if c["id"] == "probe-11")
        repaired = ar.repair_block(case["body"]).text
        self.assertEqual(repaired, case["body"])
        self.assertEqual(ar.measure_block(repaired)["misaligned_rows"], 1)

    def test_overflow_beyond_window_keeps_box_but_fixes_neighbour(self) -> None:
        body = block(
            "┌──────────┐     ┌──────────┐",
            "│ Sintaks & Var│  │ Struktur │",
            "└──────────┘     └──────────┘",
        )
        self.assertEqual(lines_of(ar.repair_block(body).text)[1], "│ Sintaks & Var│ │ Struktur │")

    def test_aligned_diagram_is_unchanged(self) -> None:
        body = block("┌───┐   ┌───┐", "│ A │──►│ B │", "└───┘   └───┘")
        self.assertEqual(ar.repair_block(body), ar.BlockRepair(body, {}))


class NormalizationTests(unittest.TestCase):
    def test_tabs_expand_to_frontend_tab_size(self) -> None:
        self.assertEqual(ar.TAB_SIZE, 2)
        result = ar.repair_block("A\t->\tB")
        self.assertEqual(result.text, "A ->  B")
        self.assertEqual(result.changes["tabs"], 2)

    def test_glyphs_map_to_approved_same_width(self) -> None:
        result = ar.repair_block("╭──╮\n│ A│ ━━▶ B\n╰──╯")
        self.assertEqual(result.text, "┌──┐\n│ A│ ──► B\n└──┘")
        for old, new in ar.GLYPH_MAP.items():
            self.assertEqual(ar._char_width(old), ar._char_width(new), old)

    def test_trailing_spaces_removed(self) -> None:
        self.assertEqual(ar.repair_block("[A]   \n │  \n[B]").text, "[A]\n │\n[B]")

    def test_oversized_block_is_untouched(self) -> None:
        body = "\n".join(["│ x │"] * (ar.MAX_BLOCK_LINES + 1))
        self.assertEqual(ar.repair_block(body).text, body)


class ChainSplitTests(unittest.TestCase):
    CHAIN = " --> ".join(f"[Tahap {n} panjang]" for n in range(1, 7))

    def test_long_standalone_chain_is_split_after_arrows(self) -> None:
        self.assertGreater(ar._width(self.CHAIN), ar.MAX_COLUMNS)
        result = ar.repair_block("Alur kerja\n" + self.CHAIN)
        out = lines_of(result.text)
        self.assertEqual(result.changes["chains"], 1)
        self.assertTrue(all(ar._width(line) <= ar.MAX_COLUMNS for line in out))
        self.assertTrue(out[1].endswith("-->"))
        self.assertTrue(out[2].startswith(ar._CHAIN_INDENT + "["))
        self.assertEqual(ar._signature(out), ar._signature(["Alur kerja", self.CHAIN]))

    def test_chain_attached_to_drawing_is_not_split(self) -> None:
        body = self.CHAIN + "\n     │\n     ▼"
        self.assertEqual(ar.repair_block(body).text, body)

    def test_long_prose_line_is_not_split(self) -> None:
        body = "Catatan: " + "kata " * 20
        self.assertEqual(ar.repair_block(body).text, body.rstrip())


class AnswerRepairTests(unittest.TestCase):
    def test_only_text_blocks_are_repaired(self) -> None:
        answer = (
            "Pengantar.\n\n```text\n┌─────┐\n│ Klien │\n└───────┘\n```\n\n"
            "```python\nx = 1   \n```\n"
        )
        repaired, report = ar.repair_answer(answer)
        self.assertIn("┌───────┐\n│ Klien │\n└───────┘", repaired)
        self.assertIn("x = 1   \n", repaired)
        self.assertEqual(report["blocks"], 1)
        self.assertEqual(report["repaired"], 1)
        self.assertEqual(report["before"]["misaligned_rows"], 2)
        self.assertEqual(report["after"]["misaligned_rows"], 0)

    def test_answer_without_diagrams_is_identical(self) -> None:
        self.assertEqual(ar.repair_answer("Halo.\n\n- satu"), ("Halo.\n\n- satu", {}))


class StreamBufferTests(unittest.TestCase):
    ANSWER = (
        "Berikut alurnya:\n\n```text\n┌─────┐\n│ Klien │──► Server\t\n└───────┘\n```\n\n"
        "Lalu kode:\n\n```python\nprint('```text')\n```\nSelesai.`kode` inline\n"
    )

    def stream(self, text: str, size: int, buffer: ar.TextFenceBuffer | None = None) -> tuple[str, ar.TextFenceBuffer]:
        buffer = buffer or ar.TextFenceBuffer()
        out = [buffer.feed(text[i:i + size]) for i in range(0, len(text), size)]
        out.append(buffer.flush())
        return "".join(out), buffer

    def test_any_chunking_matches_whole_answer_repair(self) -> None:
        expected, _ = ar.repair_answer(self.ANSWER)
        for size in (1, 2, 3, 7, 16, 64, len(self.ANSWER)):
            with self.subTest(size=size):
                streamed, buffer = self.stream(self.ANSWER, size)
                self.assertEqual(streamed, expected)
                self.assertEqual(buffer.report["blocks"], 1)

    def test_text_outside_blocks_is_not_delayed(self) -> None:
        buffer = ar.TextFenceBuffer()
        self.assertEqual(buffer.feed("Halo, ini jawab"), "Halo, ini jawab")
        self.assertEqual(buffer.feed("an.\n``"), "an.\n")
        self.assertEqual(buffer.feed("`text\n┌─"), "")
        self.assertEqual(buffer.feed("─┐\n```\n"), "```text\n┌──┐\n```\n")

    def test_backticks_mid_line_are_not_a_fence(self) -> None:
        streamed, buffer = self.stream("kata ```text\n┌─┐\n", 5)
        self.assertEqual(streamed, "kata ```text\n┌─┐\n")
        self.assertEqual(buffer.report, {})

    def test_text_fence_inside_other_block_is_ignored(self) -> None:
        answer = "````markdown\n```text\n┌─────┐\n│ x   │\n```\n````\n"
        streamed, buffer = self.stream(answer, 4)
        self.assertEqual(streamed, answer)
        self.assertEqual(buffer.report, {})

    def test_unclosed_block_is_flushed_raw(self) -> None:
        answer = "Awal\n```text\n┌─────┐\n│ x │"
        streamed, buffer = self.stream(answer, 3)
        self.assertEqual(streamed, answer)
        self.assertEqual(buffer.report["released_unrepaired"], 1)

    def test_line_cap_releases_and_passes_rest_through(self) -> None:
        rows = "".join("│ baris │\n" for _ in range(ar.MAX_BLOCK_LINES + 5))
        answer = "```text\n" + rows + "```\nsetelah\n"
        streamed, buffer = self.stream(answer, 50)
        self.assertEqual(streamed, answer)
        self.assertEqual(buffer.report["released_unrepaired"], 1)

    def test_time_cap_releases_held_block(self) -> None:
        now = [0.0]
        buffer = ar.TextFenceBuffer(clock=lambda: now[0])
        self.assertEqual(buffer.feed("```text\n│ a │\n"), "")
        now[0] = ar.MAX_HOLD_SECONDS + 1
        self.assertEqual(buffer.feed("│ b │\n"), "```text\n│ a │\n│ b │\n")
        self.assertEqual(buffer.feed("```\n"), "```\n")


class StreamIntegrationTests(unittest.IsolatedAsyncioTestCase):
    """Diagram rusak yang dialirkan per potongan kecil tampil DAN tersimpan dalam bentuk rapi (v1, v2, resume)."""

    RAW = "Alurnya:\n\n```text\n┌─────┐\n│ Klien │\n└───────┘\n```\n\nSelesai."
    FIXED = "┌───────┐\n│ Klien │\n└───────┘"

    def chunked(self, **kwargs):
        for i in range(0, len(self.RAW), 3):
            yield self.RAW[i:i + 3]

    async def run_chat(self, *, flag: str, protocol: str | None, resume: bool = False):
        import os
        from unittest import mock

        import httpx
        import main
        import test_stream_offload as harness

        saved = []

        def insert(**kwargs):
            saved.append(kwargs)
            return harness._insert_message(**kwargs)

        headers = {"X-Response-Protocol": protocol} if protocol else {}
        with harness._stream_patches({"generate_agentic_stream": self.chunked, "resume_agentic_stream": self.chunked,
                                      "insert_message": insert}):
            with mock.patch.dict(os.environ, {"AI_ASCII_REPAIR": flag}):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local",
                                             trust_env=False) as client:
                    if resume:
                        response = await client.post("/api/chat/ask-user-response", headers=headers, json={
                            "pending_id": "pending-1", "answers": [{"question": "Kapan?", "selected": ["Pagi"]}]})
                    else:
                        response = await client.post("/api/chat/stream", data=harness._CHAT_BODY, headers=headers)
        frames = harness._frames(response)
        terminal = next(f for f in frames if f["type"] in {"done", "response_done"})
        assistant = [row for row in saved if row.get("role") == "assistant"]
        return frames, terminal, assistant[-1]["content"] if assistant else None

    async def test_v1_tokens_and_saved_content_are_repaired(self) -> None:
        frames, terminal, saved = await self.run_chat(flag="on", protocol=None)
        streamed = "".join(f["text"] for f in frames if f["type"] == "token")
        self.assertIn(self.FIXED, streamed)
        self.assertIn(self.FIXED, terminal["message"])
        self.assertIn(self.FIXED, saved)

    async def test_v2_segments_and_saved_content_are_repaired(self) -> None:
        _, terminal, saved = await self.run_chat(flag="on", protocol="2")
        self.assertEqual(terminal["type"], "response_done")
        self.assertIn(self.FIXED, terminal["message"])
        self.assertIn(self.FIXED, saved)

    async def test_resume_path_is_repaired_too(self) -> None:
        _, terminal, saved = await self.run_chat(flag="on", protocol="2", resume=True)
        self.assertIn(self.FIXED, terminal["message"])
        self.assertIn(self.FIXED, saved)

    async def test_flag_off_keeps_raw_text(self) -> None:
        _, terminal, saved = await self.run_chat(flag="off", protocol=None)
        self.assertNotIn(self.FIXED, terminal["message"])
        self.assertIn("┌─────┐\n│ Klien │", saved)


if __name__ == "__main__":
    unittest.main()
