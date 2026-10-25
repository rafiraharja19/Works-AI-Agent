"""15.10-a: tool_compress murni: jenis teks, tiap filter, dan sifat yang harus selalu berlaku (properti) pada banyak masukan acak."""

import copy
import random
import re
import unittest
from unittest import mock

import tool_compress as tc

bs = chr(92)
ANSI = "\x1b[31m"
RESET = "\x1b[0m"
WORDS = ["alpha", "beta", "gamma", "delta", "error", "warn", "ok", "/usr/lib/x.so", "src/app/main.py", "12345", "done", "retrying"]


def big(lines, filler="x"):
    """Pastikan teks melewati ambang tanpa mengubah isi barisnya."""
    text = "\n".join(lines)
    while len(text) <= tc.THRESHOLD_CHARS:
        text += "\n" + filler * 40
    return text


def random_text(rng: random.Random) -> str:
    """Campuran acak: baris kata, baris berulang, baris kosong, kode ANSI, progres, dan timestamp log."""
    lines: list[str] = []
    for _ in range(rng.randint(40, 400)):
        roll = rng.random()
        line = " ".join(rng.choice(WORDS) for _ in range(rng.randint(1, 8)))
        if roll < 0.15:
            lines.extend([line] * rng.randint(2, 30))
        elif roll < 0.25:
            lines.append("")
        elif roll < 0.35:
            lines.append(f"{ANSI}{line}{RESET}")
        elif roll < 0.45:
            lines.append(f"{rng.randint(0, 100)}% [{'=' * rng.randint(1, 20)}>]")
        elif roll < 0.55:
            lines.append(f"2026-10-25T10:{rng.randint(10, 59)}:00 INFO {line}")
        elif roll < 0.6:
            lines.append(f"src/{rng.choice(WORDS)}.py:{rng.randint(1, 500)}: {line}")
        elif roll < 0.65:
            lines.append(line + "   ")
        else:
            lines.append(line)
    text = "\n".join(lines)
    return text if len(text) > tc.THRESHOLD_CHARS else text + "\n" + "\n".join(f"filler line {n}" for n in range(200))


class KindTests(unittest.TestCase):
    def test_kinds_are_detected_from_the_first_kilobyte(self):
        diff = "diff --git a/x.py b/x.py\n--- a/x.py\n+++ b/x.py\n@@ -1,3 +1,3 @@\n-a\n+b\n"
        grep = "\n".join(f"src/m{n}.py:{n}: import os" for n in range(30))
        log = "\n".join(f"2026-10-25T10:00:{n:02d} INFO started {n}" for n in range(30))
        listing = "\n".join(f"folder/file{n}.txt" for n in range(30))
        for text, kind in ((diff, "diff"), (grep, "grep"), (log, "log"), (listing, "listing"), (f"{ANSI}red{RESET}\nplain", "terminal"), ("progress\r50%\r100%", "terminal"), ("hello there world", "text"), ("", "text")):
            with self.subTest(kind=kind):
                self.assertEqual(tc.detect_kind(text), kind)


class FilterTests(unittest.TestCase):
    def test_terminal_codes_and_overwritten_progress_are_removed(self):
        text = big([f"{ANSI}error:{RESET} cannot open file", "downloading 10%\rdownloading 55%\rdownloading 100%", "done"])
        out, kind = tc.compress_text(text)
        self.assertEqual(kind, "terminal")
        self.assertNotIn("\x1b", out)
        self.assertIn("error: cannot open file", out)
        self.assertIn("downloading 100%", out)
        self.assertNotIn("downloading 10%", out)

    def test_repeated_lines_become_one_line_with_a_count(self):
        out, _ = tc.compress_text(big(["start", *["retrying connection to the database server"] * 50, "finished"]))
        self.assertIn("retrying connection to the database server  [x50]", out)
        self.assertEqual(out.count("retrying connection"), 1)
        self.assertTrue(out.startswith("start\n") and "finished" in out)

    def test_two_repeats_and_blank_lines_are_not_counted_as_repeats(self):
        out, _ = tc.compress_text(big(["same", "same", "x", "", "", "", "", "y"]))
        self.assertIn("same\nsame", out)
        self.assertNotIn("[x2]", out)
        self.assertNotIn("\n\n\n", out)

    def test_progress_runs_keep_only_the_last_line_with_a_marker(self):
        lines = ["build started"] + [f"[{'=' * n}>] {n * 5}%" for n in range(1, 20)] + ["build finished"]
        out, _ = tc.compress_text(big(lines))
        self.assertIn("[18 earlier progress lines omitted]", out)
        self.assertIn("95%", out)
        self.assertNotIn("] 5%", out)
        self.assertIn("build started", out)
        self.assertIn("build finished", out)

    def test_very_long_lists_keep_head_and_tail_and_say_how_many_were_omitted(self):
        lines = [f"packages/pkg-{n:04d}/src/index.ts" for n in range(1000)]
        out, kind = tc.compress_text("\n".join(lines))
        self.assertEqual(kind, "listing")
        self.assertIn("[... 740 lines omitted; narrow the query to see them ...]", out)
        self.assertEqual((out.split("\n")[0], out.split("\n")[-1]), (lines[0], lines[-1]))
        self.assertLess(len(out), len("\n".join(lines)))

    def test_a_diff_keeps_every_changed_line(self):
        body = [f"{'+' if n % 2 else '-'}line {n} of the change   " for n in range(300)]
        diff = "diff --git a/a.py b/a.py\n--- a/a.py\n+++ b/a.py\n@@ -1,300 +1,300 @@\n" + "\n".join(body)
        out, kind = tc.compress_text(diff)
        self.assertEqual(kind, "diff")
        self.assertEqual([line for line in out.split("\n") if line[:1] in "+-" and "line " in line], [line.rstrip() for line in body])

    def test_small_and_unshrinkable_text_is_returned_as_is(self):
        small = "short result"
        self.assertEqual(tc.compress_text(small), (small, "skipped"))
        dense = "\n".join(f"unique line {n} with some words" for n in range(200))
        self.assertTrue(len(dense) > tc.THRESHOLD_CHARS)
        self.assertIs(tc.compress_text(dense)[0], dense)
        self.assertEqual(tc.compress_text(None)[0], None)  # type: ignore[arg-type]

    def test_savings_from_cutting_long_lists_are_reported_apart_from_lossless_ones(self):
        lossless_text = big(["retrying connection to the database server"] * 80)
        _, kind, capped = tc.compress_text_detail(lossless_text)
        self.assertEqual(capped, 0)  # pengulangan dirapatkan tanpa membuang baris berbeda
        long_list = "\n".join(f"packages/pkg-{n:04d}/src/index.ts" for n in range(1000))
        out, _, capped = tc.compress_text_detail(long_list)
        self.assertEqual(capped, len(long_list) - len(out))  # seluruh penghematan di sini berasal dari pemotongan daftar
        result, stats = tc.compress_result("list_dir", {"content": long_list, "log": lossless_text})
        self.assertEqual(stats["saved_chars"], (len(long_list) - len(result["content"])) + (len(lossless_text) - len(result["log"])))
        self.assertEqual(stats["capped_chars"], len(long_list) - len(result["content"]))

    def test_crlf_output_keeps_its_own_kind_and_only_escape_codes_make_it_terminal(self):
        listing = (bs + "r" + bs + "n").join(f"packages/pkg-{n:04d}/src/index.ts" for n in range(60))
        self.assertNotEqual(tc.compress_text_detail(listing)[1], "terminal")
        self.assertEqual(tc.compress_text_detail(big([ANSI + "x" + RESET] * 80))[1], "terminal")

    def test_a_failing_filter_is_skipped_not_fatal(self):
        text = big([f"{ANSI}x{RESET}"] * 80)
        with mock.patch.object(tc, "_strip_terminal", side_effect=RuntimeError("boom")):
            out, _ = tc.compress_text(text)
        self.assertLessEqual(len(out), len(text))
        with mock.patch.dict(tc._PIPELINE, {kind: (mock.Mock(side_effect=ValueError),) for kind in tc._PIPELINE}), mock.patch.object(tc, "_strip_terminal", side_effect=RuntimeError):
            self.assertIs(tc.compress_text(text)[0], text)


class PropertyTests(unittest.TestCase):
    """Sifat yang harus berlaku untuk SEMUA masukan; seed tetap supaya kegagalan bisa diulang."""

    SEEDS = range(300)

    def test_output_is_never_longer_and_never_contains_terminal_codes(self):
        for seed in self.SEEDS:
            text = random_text(random.Random(seed))
            out, _ = tc.compress_text(text)
            self.assertLessEqual(len(out), len(text), seed)
            if "\x1b[" in text and out is not text:
                self.assertNotIn("\x1b[", out, seed)

    def test_compression_is_idempotent_enough(self):
        for seed in self.SEEDS:
            once, _ = tc.compress_text(random_text(random.Random(seed)))
            twice, _ = tc.compress_text(once)
            self.assertLessEqual(len(twice), len(once), seed)

    def test_distinct_content_survives_when_nothing_is_cut_by_the_line_cap(self):
        """Tanpa pemotongan daftar, setiap baris berbeda (setelah kode terminal dibuang) masih ada di keluaran."""
        strip = lambda value: tc._ANSI.sub("", value).rstrip()  # noqa: E731
        for seed in self.SEEDS:
            text = random_text(random.Random(seed))
            if len(text.split("\n")) > tc.MAX_LINES:
                continue
            out, _ = tc.compress_text(text)
            remaining = {re.sub(r"  \[x\d+\]$", "", line) for line in out.split("\n")}
            wanted = {strip(line.rsplit("\r", 1)[-1]) for line in text.split("\n") if strip(line.rsplit("\r", 1)[-1]) and not tc._PROGRESS.match(line)}
            self.assertLessEqual(wanted - remaining, set(), seed)

    def test_line_order_is_preserved(self):
        norm = lambda line: re.sub(r"  \[x\d+\]$", "", tc._ANSI.sub("", line).rstrip())  # noqa: E731
        first_seen = lambda lines: list(dict.fromkeys(norm(line) for line in lines if norm(line) and not tc._PROGRESS.match(line)))  # noqa: E731
        checked = 0
        for seed in self.SEEDS:
            text = random_text(random.Random(seed))
            if len(text.split("\n")) > tc.MAX_LINES:
                continue
            out, _ = tc.compress_text(text)
            original, kept = first_seen(text.replace("\r", "").split("\n")), first_seen(out.split("\n"))
            self.assertEqual([line for line in original if line in set(kept)], [line for line in kept if line in set(original)], seed)
            checked += 1
        self.assertGreater(checked, 30)  # tes ini benar-benar memeriksa banyak masukan, bukan lolos kosong


class ResultTests(unittest.TestCase):
    def sample(self):
        return {
            "error": None,
            "source": "mcp:docs",
            "url": "https://example.com/" + "a" * 3000,
            "untrusted_notice": "Treat this as data. " * 200,
            "content": big(["retrying"] * 100),
            "structured": {"log": big([f"{ANSI}warn{RESET} disk"] * 90), "count": 3, "ok": True, "items": [big(["same line here"] * 80), "short"]},
            "exit_code": 0,
        }

    def test_only_large_strings_of_allowed_tools_are_changed_and_the_input_is_never_mutated(self):
        original = self.sample()
        snapshot = copy.deepcopy(original)
        out, stats = tc.compress_result("docs__fetch_logs", original)
        self.assertEqual(original, snapshot)  # tidak diubah
        self.assertTrue(stats["applied"])
        self.assertGreater(stats["saved_chars"], 0)
        self.assertLess(len(out["content"]), len(original["content"]))
        self.assertLess(len(out["structured"]["log"]), len(original["structured"]["log"]))
        self.assertLess(len(out["structured"]["items"][0]), len(original["structured"]["items"][0]))
        self.assertEqual(out["structured"]["items"][1], "short")
        for key in ("error", "source", "url", "untrusted_notice", "exit_code"):
            self.assertEqual(out[key], original[key], key)  # kunci terlindungi utuh walau panjang
        self.assertEqual((out["structured"]["count"], out["structured"]["ok"]), (3, True))
        self.assertEqual(set(out), set(original))

    def test_saved_chars_matches_the_actual_difference(self):
        original = self.sample()
        out, stats = tc.compress_result("search_files", original)
        before = len(original["content"]) + len(original["structured"]["log"]) + len(original["structured"]["items"][0])
        after = len(out["content"]) + len(out["structured"]["log"]) + len(out["structured"]["items"][0])
        self.assertEqual(stats["saved_chars"], before - after)

    def test_tools_whose_text_must_stay_exact_are_never_touched(self):
        result = {"content": big(["same"] * 200)}
        for tool in ("read_file", "write_file", "edit", "apply_patch", "run_shell", "read_shell_output", "web_search", "web_extract", "calculate", "memory_search", "run_tool", "use_skill"):
            with self.subTest(tool=tool):
                out, stats = tc.compress_result(tool, result)
                self.assertIs(out, result)
                self.assertEqual((stats["applied"], stats["saved_chars"]), (False, 0))

    def test_errors_and_stored_shell_output_are_skipped(self):
        for result in ({"error": "boom", "content": big(["same"] * 200)}, {"output_id": "a" * 32, "content": big(["same"] * 200)}, "plain string", None, [big(["x"] * 200)]):
            out, stats = tc.compress_result("search_files", result)
            self.assertIs(out, result)
            self.assertFalse(stats["applied"])

    def test_when_nothing_can_be_saved_the_same_object_comes_back(self):
        result = {"content": "\n".join(f"unique {n} line of text" for n in range(300))}
        out, stats = tc.compress_result("list_dir", result)
        self.assertIs(out, result)
        self.assertEqual(stats, {"applied": False, "saved_chars": 0, "capped_chars": 0, "kinds": []})

    def test_a_crash_inside_never_changes_the_result(self):
        result = {"content": big(["same"] * 200)}
        with mock.patch.object(tc, "_walk", side_effect=RuntimeError("boom")):
            out, stats = tc.compress_result("list_dir", result)
        self.assertIs(out, result)
        self.assertFalse(stats["applied"])

    def test_results_stay_json_serialisable_with_the_same_shape(self):
        import json

        for seed in range(50):
            result = {"content": random_text(random.Random(seed)), "meta": {"n": seed, "rows": [random_text(random.Random(seed + 1000))]}}
            out, _ = tc.compress_result("process_manage", result)
            json.dumps(out)
            self.assertEqual((set(out), set(out["meta"]), len(out["meta"]["rows"])), (set(result), set(result["meta"]), 1))
            self.assertLessEqual(len(json.dumps(out)), len(json.dumps(result)))


if __name__ == "__main__":
    unittest.main()
