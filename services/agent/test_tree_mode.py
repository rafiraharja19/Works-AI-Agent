"""Percakapan bercabang menyala bawaan sejak Fase 12; env mematikannya."""

import os
import unittest
from unittest import mock

import tree_mode


class TreeModeDefaultTests(unittest.TestCase):
    def test_default_is_on_when_env_is_unset(self):
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("AI_CONVERSATION_TREE", None)
            self.assertTrue(tree_mode.enabled())

    def test_env_can_turn_it_off_or_on_explicitly(self):
        for value, expected in (("off", False), ("0", False), ("false", False), ("on", True), ("1", True), ("true", True)):
            with self.subTest(value), mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": value}):
                self.assertIs(tree_mode.enabled(), expected)


if __name__ == "__main__":
    unittest.main()
