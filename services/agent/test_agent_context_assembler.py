"""Urutan tempelan prompt giliran (31e.5)."""

import unittest

from agent_context import assembler


class AssemblerTests(unittest.TestCase):
    def test_classic_keeps_the_given_order_and_skips_empty_blocks(self):
        blocks = {"repair": "R", "interview": "I", "goal": "", "environment": "E", "git": None}
        self.assertEqual(assembler.assemble("base", blocks), "base\n\nI\n\nE\n\nR")
        self.assertEqual(assembler.assemble("base", {}), "base")

    def test_unknown_block_name_is_refused(self):
        with self.assertRaises(KeyError):
            assembler.assemble("base", {"typo": "x"})

    def test_stable_first_moves_fixed_sections_ahead_and_keeps_relative_order(self):
        names = [name for name, _ in assembler.stable_first(assembler.CLASSIC)]
        self.assertEqual(names[:2], ["environment", "learning"])
        self.assertEqual(names[2:], [name for name, stable in assembler.CLASSIC if not stable])


if __name__ == "__main__":
    unittest.main()
