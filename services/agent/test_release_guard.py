import os
import unittest
from unittest import mock

import artifact_tools
import release_guard
import response_outline
import tree_mode


class ReleaseGuardTests(unittest.TestCase):
    def test_production_foundation_disables_all_opt_ins(self) -> None:
        env = {
            "APP_ENV": "production",
            "WORKS_RELEASE_STAGE": "foundation",
            "AI_CONVERSATION_TREE": "on",
            "AI_RESPONSE_OUTLINE": "true",
            "AI_ARTIFACT_TOOLS": "on",
        }
        with mock.patch.dict(os.environ, env, clear=False):
            self.assertTrue(release_guard.foundation_locked())
            self.assertFalse(tree_mode.flag_enabled())
            self.assertFalse(response_outline.enabled())
            self.assertFalse(artifact_tools.enabled())
            self.assertFalse(release_guard.allow_opt_in(True, "tree"))

    def test_local_can_exercise_all_opt_ins(self) -> None:
        with mock.patch.dict(os.environ, {
            "APP_ENV": "",
            "APP_ENV": "test",
            "WORKS_RELEASE_STAGE": "foundation",
        }, clear=False):
            self.assertFalse(release_guard.foundation_locked())
            self.assertTrue(release_guard.allow_opt_in(True, "research"))

    def test_production_stages_only_unlock_their_capabilities(self) -> None:
        with mock.patch.dict(os.environ, {
            "APP_ENV": "production",
            "WORKS_RELEASE_STAGE": "tree",
        }, clear=False):
            self.assertFalse(release_guard.foundation_locked())
            self.assertTrue(release_guard.allow_opt_in(True, "tree"))
            self.assertFalse(release_guard.allow_opt_in(True, "research"))
            self.assertFalse(release_guard.allow_opt_in(True, "outline"))
        with mock.patch.dict(os.environ, {
            "APP_ENV": "production",
            "WORKS_RELEASE_STAGE": "research",
        }, clear=False):
            self.assertTrue(release_guard.allow_opt_in(True, "tree"))
            self.assertTrue(release_guard.allow_opt_in(True, "research"))
            self.assertFalse(release_guard.allow_opt_in(True, "artifact_tools"))
        with mock.patch.dict(os.environ, {
            "APP_ENV": "production",
            "WORKS_RELEASE_STAGE": "canary",
        }, clear=False):
            self.assertTrue(release_guard.allow_opt_in(True, "protocol_v2"))

    def test_unknown_stage_fails_closed_to_foundation(self) -> None:
        with mock.patch.dict(os.environ, {
            "APP_ENV": "production",
            "WORKS_RELEASE_STAGE": "typo",
        }, clear=False):
            self.assertEqual(release_guard.stage(), "foundation")
            self.assertTrue(release_guard.foundation_locked())
            self.assertFalse(release_guard.allows("tree"))


if __name__ == "__main__":
    unittest.main()
