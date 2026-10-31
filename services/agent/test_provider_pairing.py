"""Fase 21.2 (AB-04-02, AB-04-03): pasangan tool call dan kunci provider Gemini tambahan."""

import unittest
from unittest import mock

import provider_router
from providers.common import pair_tool_ids
from providers.messages import message, text_part, tool_call_part, tool_result_part


class PairingTests(unittest.TestCase):
    def test_complete_pairs_are_unchanged_apart_from_ids(self):
        msgs = [message("user", [text_part("hai")]), message("assistant", [tool_call_part("search", {"q": 1})]), message("user", [tool_result_part("search", {"ok": 1})])]
        out = pair_tool_ids(msgs)
        self.assertEqual(len(out), 3)
        self.assertEqual(out[1]["parts"][0]["id"], out[2]["parts"][0]["id"])

    def test_an_orphan_call_gets_a_synthetic_result_right_after_it(self):
        msgs = [message("user", [text_part("a")]), message("assistant", [tool_call_part("search", {})]), message("user", [text_part("lanjut")])]
        out = pair_tool_ids(msgs)
        self.assertEqual([m["role"] for m in out], ["user", "assistant", "user", "user"])
        patch = out[2]["parts"][0]
        self.assertEqual((patch["type"], patch["name"], patch["id"]), ("tool_result", "search", out[1]["parts"][0]["id"]))

    def test_orphan_is_merged_into_the_next_result_message(self):
        msgs = [
            message("assistant", [tool_call_part("a", {}), tool_call_part("b", {})]),
            message("user", [tool_result_part("b", {"ok": 1})]),
        ]
        out = pair_tool_ids(msgs)
        self.assertEqual(len(out), 2)
        ids = {p["id"] for p in out[0]["parts"]}
        self.assertEqual({p["id"] for p in out[1]["parts"]}, ids)


class ExtraGeminiProviderTests(unittest.TestCase):
    def test_additional_gemini_provider_uses_its_own_key_ref(self):
        built = []
        with mock.patch.object(provider_router, "_gemini_client_for", side_effect=lambda ref: built.append(ref) or object()):
            extra = provider_router._build({"id": "gemini-kedua", "kind": "gemini", "api_key_ref": "secret:kunci_dua"}, lambda: "global")
            extra.client  # memicu getter
            default = provider_router._build({"id": "gemini", "kind": "gemini", "api_key_ref": "env:GEMINI_API_KEY"}, lambda: "global")
        self.assertEqual(built, ["secret:kunci_dua"])
        self.assertIsNotNone(default)


if __name__ == "__main__":
    unittest.main()
