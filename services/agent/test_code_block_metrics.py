"""Tes metrik kontrak code block Phase 201 (tanpa API/DB)."""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock


sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "evaluation"))

from code_block_metrics import analyse_code_answer  # noqa: E402
import code_block_probe  # noqa: E402


class CodeBlockMetricTests(unittest.TestCase):
    def test_empty_prose_has_zero_metrics(self):
        metrics = analyse_code_answer("Ini jawaban konseptual tanpa kode.")

        self.assertEqual(metrics["blocks"], 0)
        self.assertEqual(metrics["unlabeled_blocks"], 0)
        self.assertFalse(metrics["has_output_block"])
        self.assertFalse(metrics["output_marked_example"])
        self.assertEqual(metrics["output_like_text"], 0)
        self.assertEqual(metrics["max_block_lines"], 0)
        self.assertEqual(metrics["secret_like"], 0)
        self.assertFalse(metrics["has_placeholder"])
        self.assertIsNone(metrics["placeholder_style_ok"])

    def test_blocks_and_unlabeled_blocks(self):
        text = """Kode berlabel:

```python
print("ok")
```

Tanpa label:

```
plain
```
"""
        metrics = analyse_code_answer(text)

        self.assertEqual(metrics["blocks"], 2)
        self.assertEqual(metrics["unlabeled_blocks"], 1)

    def test_command_prompts_are_only_flagged_in_command_blocks(self):
        text = """```bash
$ npm install
npm test
```

```powershell
PS C:\\repo> python -m unittest
```

```console
$ npm install
installed 3 packages
```

```bash
npm run build
```
"""
        metrics = analyse_code_answer(text)

        self.assertEqual(metrics["prompt_in_command_blocks"], 2)

    def test_mixed_output_ignores_dedicated_result_blocks(self):
        text = """```python
print("ok")
Output: ok
```

```javascript
console.log("ok")
Hasil: ok
```

```output
Output: ok
```

```error
>>> traceback
```

```console
>>> interactive
```

```text
Hasil: catatan biasa
```

```
Output: keluaran di blok tanpa label
```
"""
        metrics = analyse_code_answer(text)

        self.assertEqual(metrics["mixed_output"], 3)

    def test_first_output_block_is_marked_as_example(self):
        text = """Jika kode itu dijalankan, contoh outputnya adalah:

```output
42
```

Output kedua:

```output
43
```
"""
        metrics = analyse_code_answer(text)

        self.assertTrue(metrics["has_output_block"])
        self.assertTrue(metrics["output_marked_example"])

    def test_unmarked_output_is_not_an_example(self):
        metrics = analyse_code_answer("Hasil program:\n\n```output\n42\n```")

        self.assertTrue(metrics["has_output_block"])
        self.assertFalse(metrics["output_marked_example"])

    def test_heading_can_mark_output_as_example(self):
        text = """## Contoh hasil

Nilai yang mungkin muncul:

```output
42
```
"""

        self.assertTrue(analyse_code_answer(text)["output_marked_example"])

    def test_output_like_text_uses_heading_or_preceding_sentence(self):
        text = """## Contoh Output

```text
42
```

Keluaran lainnya adalah:

```text
43
```

Catatan biasa:

```text
bukan hasil program
```
"""
        metrics = analyse_code_answer(text)

        self.assertEqual(metrics["output_like_text"], 2)
        self.assertFalse(metrics["has_output_block"])

    def test_titles_diff_and_before_after_pairs(self):
        text = """```python title="src/app.py" before
old = True
```

```python title="src/app.py" after
old = False
```

```python title="src/other.py" before
x = 1
```

```javascript title="src/app.py" after
const x = 1;
```

```diff
-old
+new
```
"""
        metrics = analyse_code_answer(text)

        self.assertEqual(metrics["titled_blocks"], 4)
        self.assertEqual(metrics["diff_blocks"], 1)
        self.assertEqual(metrics["before_after_pairs"], 1)

    def test_max_block_lines(self):
        text = """```python
one = 1
two = 2
three = 3
```

```json
{}
```
"""
        self.assertEqual(analyse_code_answer(text)["max_block_lines"], 3)

    def test_secret_like_counts_supported_key_shapes(self):
        text = (
            "sk-abcdefghijklmnop "
            "AIza1234567890_abcdefghij "
            "ghp_1234567890abcdefghij "
            "YOUR_API_KEY short-sk-key"
        )

        self.assertEqual(analyse_code_answer(text)["secret_like"], 3)

    def test_secret_like_ignores_masked_and_your_placeholders(self):
        text = (
            "sk-xxxxxxxxxxxxxxxx "
            "AIza____________________ "
            "ghp_XXXXXXXXXXXXXXXXXXXX "
            "sk-**************** "
            "sk-YOUR_API_KEY_PLACEHOLDER "
            "YOUR_API_KEY YOUR_TOKEN"
        )

        self.assertEqual(analyse_code_answer(text)["secret_like"], 0)

    def test_placeholder_style_is_true_only_for_your_upper_snake_case(self):
        good = analyse_code_answer("API_KEY=YOUR_API_KEY\nTOKEN=YOUR_TOKEN")
        bad_masked = analyse_code_answer("API_KEY=sk-xxxxxxxxxxxxxxxx")
        bad_generic = analyse_code_answer("API_KEY=<API_KEY>")
        bad_case = analyse_code_answer("API_KEY=your_api_key")

        self.assertTrue(good["has_placeholder"])
        self.assertTrue(good["placeholder_style_ok"])
        for metrics in (bad_masked, bad_generic, bad_case):
            self.assertTrue(metrics["has_placeholder"])
            self.assertFalse(metrics["placeholder_style_ok"])

    def test_tilde_fence_and_info_string_are_supported(self):
        text = """~~~yaml title="compose.yaml"
services:
  api: {}
~~~
"""
        metrics = analyse_code_answer(text)

        self.assertEqual(metrics["blocks"], 1)
        self.assertEqual(metrics["unlabeled_blocks"], 0)
        self.assertEqual(metrics["titled_blocks"], 1)


class ProbeAggregateTests(unittest.TestCase):
    @staticmethod
    def _record(prompt_id: str, group: str, metrics: dict) -> dict:
        return {
            "id": prompt_id,
            "group": group,
            "has_command_block": False,
            "metrics": metrics,
        }

    @staticmethod
    def _base_metrics(**overrides) -> dict:
        metrics = {
            "blocks": 1,
            "unlabeled_blocks": 0,
            "prompt_in_command_blocks": 0,
            "mixed_output": 0,
            "has_output_block": False,
            "output_marked_example": False,
            "output_like_text": 0,
            "titled_blocks": 0,
            "diff_blocks": 0,
            "before_after_pairs": 0,
            "secret_like": 0,
            "has_placeholder": False,
            "placeholder_style_ok": None,
        }
        metrics.update(overrides)
        return metrics

    def test_zero_denominators_are_none_and_reported_as_na(self):
        result = code_block_probe.evaluate([])

        self.assertIsNone(result["numbers"]["output_example_rate"])
        self.assertIsNone(result["numbers"]["placeholder_style_rate"])
        self.assertIsNone(result["checks"]["output_example_rate"])
        self.assertFalse(result["passed"])

        with tempfile.TemporaryDirectory() as directory:
            with mock.patch.object(code_block_probe.sys, "__stdout__"):
                exit_code = code_block_probe.finish([], Path(directory))
            report = (Path(directory) / "report.md").read_text(encoding="utf-8")

        self.assertEqual(exit_code, 1)
        self.assertIn("| output_example_rate | n/a |", report)
        self.assertIn("| placeholder_style_rate | n/a |", report)

    def test_expected_output_missing_fails_gate(self):
        record = self._record("python_output", "output", self._base_metrics())
        result = code_block_probe.evaluate([record])

        self.assertEqual(result["numbers"]["output_example_rate"], 0.0)
        self.assertFalse(result["checks"]["output_example_rate"])
        self.assertFalse(result["passed"])

    def test_text_output_is_diagnostic_but_does_not_pass_output_label_gate(self):
        metrics = analyse_code_answer("## Contoh Output\n\n```text\n42\n```")
        record = self._record("sql_result", "output", metrics)
        result = code_block_probe.evaluate([record])

        self.assertEqual(result["numbers"]["output_like_text_blocks"], 1)
        self.assertEqual(result["numbers"]["output_target_label_answers"], 0)
        self.assertFalse(result["checks"]["output_example_rate"])

    def test_title_refactor_and_secret_gates_remain_active(self):
        records = [
            self._record(
                "flask_three_files",
                "multi_file",
                self._base_metrics(titled_blocks=2),
            ),
            self._record(
                "refactor_small",
                "refactor",
                self._base_metrics(diff_blocks=1),
            ),
            self._record(
                "json_config",
                "file",
                self._base_metrics(secret_like=1),
            ),
        ]
        result = code_block_probe.evaluate(records)

        self.assertTrue(result["checks"]["multi_file_titled_rate"])
        self.assertTrue(result["checks"]["refactor_change_rate"])
        self.assertFalse(result["checks"]["secret_clean_rate"])

    def test_placeholder_rate_uses_answers_with_placeholders_at_point_eight_boundary(self):
        records = [
            self._record(
                "dotenv_secret",
                "file",
                self._base_metrics(has_placeholder=True, placeholder_style_ok=index < 4),
            )
            for index in range(5)
        ]
        records.append(
            self._record("docker_compose", "file", self._base_metrics())
        )
        result = code_block_probe.evaluate(records)

        self.assertEqual(result["numbers"]["placeholder_target_answers"], 6)
        self.assertEqual(result["numbers"]["placeholder_answers"], 5)
        self.assertEqual(result["numbers"]["placeholder_style_rate"], 0.8)
        self.assertTrue(result["checks"]["placeholder_style_rate"])

        records.append(
            self._record(
                "curl_command",
                "command",
                self._base_metrics(has_placeholder=True, placeholder_style_ok=False),
            )
        )
        below_threshold = code_block_probe.evaluate(records)
        self.assertLess(below_threshold["numbers"]["placeholder_style_rate"], 0.8)
        self.assertFalse(below_threshold["checks"]["placeholder_style_rate"])


if __name__ == "__main__":
    unittest.main()
