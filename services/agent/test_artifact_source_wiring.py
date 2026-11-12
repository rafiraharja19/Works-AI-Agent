"""14b.B3f (audit B3, N14b-13): artifact web-app yang dibuat sesudah `use_skill` membawa `source` skill/plugin dari alur produksi, bukan hanya lewat `source_scope`.

Tes payload pemakaian (N14b-15) ada di sini juga: kolom B3g harus ikut di jalur aktif yang dibaca klien.
"""

import unittest

import artifacts
import conversations
import run_context
import tools_skills as ts
import skills_store as ss
from store import chat_data, db
from test_skill_tools import SkillToolCase
from test_skills import write_skill

BODY = "<div>halo</div>"


def source_now() -> dict:
    payload = artifacts.validate_artifact_tag("web-app", "App", BODY)
    return payload.source.model_dump()


class SourceWiringTests(SkillToolCase):
    def run_in_turn(self):
        token = run_context.set_current(run_context.RunContext(task_id="task-uji"))
        self.addCleanup(run_context._current.reset, token)

    def install_skill(self, name: str, origin=None):
        folder = write_skill(self.src, name=name)
        result = ss.stage(folder, source="folder", origin=origin)
        if result.get("proposal"):
            ss.approve(folder.name)
        return folder

    def test_a_loaded_skill_becomes_the_artifact_source(self):
        self.install_skill("skill-biasa")
        self.run_in_turn()
        self.assertEqual(source_now(), {"type": "model", "name": "AI model"})  # sebelum skill dimuat
        outcome, _ = ts.dispatch_skill_tool_call("use_skill", {"name": "skill-biasa"})
        self.assertNotIn("error", outcome)
        self.assertEqual(source_now(), {"type": "skill", "name": "skill-biasa"})

    def test_a_skill_that_came_from_a_plugin_names_the_plugin(self):
        self.install_skill("skill-plugin", origin="plugin:alat-desain@1.2.0")
        self.run_in_turn()
        ts.dispatch_skill_tool_call("use_skill", {"name": "skill-plugin"})
        self.assertEqual(source_now(), {"type": "plugin", "name": "alat-desain"})

    def test_the_most_recently_loaded_skill_wins(self):
        self.install_skill("skill-a")
        self.install_skill("skill-b", origin="plugin:paket@1.0")
        self.run_in_turn()
        ts.dispatch_skill_tool_call("use_skill", {"name": "skill-a"})
        ts.dispatch_skill_tool_call("use_skill", {"name": "skill-b"})
        self.assertEqual(source_now(), {"type": "plugin", "name": "paket"})

    def test_a_failed_load_and_a_turn_without_skills_stay_model(self):
        self.run_in_turn()
        outcome, _ = ts.dispatch_skill_tool_call("use_skill", {"name": "tidak-ada"})
        self.assertIn("error", outcome)
        self.assertEqual(source_now(), {"type": "model", "name": "AI model"})

    def test_outside_a_run_nothing_leaks_between_calls(self):
        self.install_skill("skill-luar")
        ts.dispatch_skill_tool_call("use_skill", {"name": "skill-luar"})  # tanpa run (task_id kosong): tidak dicatat
        self.assertEqual(source_now(), {"type": "model", "name": "AI model"})

    def test_an_explicit_scope_still_wins(self):
        self.install_skill("skill-scope")
        self.run_in_turn()
        ts.dispatch_skill_tool_call("use_skill", {"name": "skill-scope"})
        with artifacts.source_scope("plugin", "paksa"):
            self.assertEqual(source_now(), {"type": "plugin", "name": "paksa"})


class MessagePayloadUsageTests(unittest.TestCase):
    def test_the_active_path_carries_usage_and_final_status(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        conversation = db.insert("conversations", {})["id"]
        user = db.insert("messages", {"conversation_id": conversation, "role": "user", "content": "tanya"})["id"]
        self.assertTrue(conversations.advance_active_leaf(conversation, None, user))
        bot = db.insert("messages", {"conversation_id": conversation, "role": "assistant", "content": "jawab", "parent_id": user,
                                     "input_tokens": 1200, "output_tokens": 30, "cost_usd": 0.0012, "fallback_from": "mahal", "duration_ms": 900,
                                     "final_status": "stopped", "error_code": "timeout"})["id"]
        self.assertTrue(conversations.advance_active_leaf(conversation, user, bot))
        message = next(item for item in chat_data.active_path(conversation) if item["id"] == bot)
        self.assertEqual({key: message[key] for key in ("input_tokens", "output_tokens", "cost_usd", "fallback_from", "duration_ms", "final_status", "error_code")},
                         {"input_tokens": 1200, "output_tokens": 30, "cost_usd": 0.0012, "fallback_from": "mahal", "duration_ms": 900, "final_status": "stopped", "error_code": "timeout"})
        older = next(item for item in chat_data.active_path(conversation) if item["id"] == user)
        self.assertIsNone(older["input_tokens"])  # pesan tanpa pemakaian = NULL, kunci tetap ada


if __name__ == "__main__":
    unittest.main()
