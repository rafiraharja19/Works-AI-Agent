"""Loader preset provider (22.2-a): berkas yang dikirim valid, dan tiap aturan penolakan."""

import copy
import unittest
from pathlib import Path

import provider_presets as pp

LOCAL = dict(id="x", name="X", kind="openai_compat", base_url="http://localhost:1/v1", secret_name=None, key_page_url=None, local=True, free_tier=False, group="On this computer")
CLOUD = dict(id="y", name="Y", kind="openai_compat", base_url="https://api.y.com/v1", secret_name="y_api_key", key_page_url="https://y.com/keys", local=False, free_tier=False, group="Cloud")


def doc(*entries):
    return {"version": 1, "presets": [copy.deepcopy(e) for e in entries]}


class ShippedFileTests(unittest.TestCase):
    def test_shipped_file_loads_with_local_first(self):
        presets = pp.load()
        self.assertEqual([p["id"] for p in presets[:5]], ["ollama", "lmstudio", "llamacpp", "jan", "vllm"])
        self.assertTrue(all(p["local"] for p in presets[:5]))
        self.assertTrue(any(not p["local"] for p in presets))

    def test_only_proven_free_tiers_are_marked(self):
        self.assertEqual({p["id"] for p in pp.load() if p["free_tier"]}, {"groq", "openrouter", "gemini"})

    def test_kinds_match_provider_admin(self):
        source = (Path(pp.__file__).parent / "provider_admin.py").read_text(encoding="utf-8")
        self.assertIn(f"KINDS = {pp.KINDS!r}".replace("'", '"'), source)

    def test_file_is_lf(self):
        self.assertNotIn(b"\r", pp.PRESETS_FILE.read_bytes())


class RejectTests(unittest.TestCase):
    def rejects(self, *entries):
        with self.assertRaises(pp.PresetError):
            pp.parse(doc(*entries))

    def test_valid(self):
        self.assertEqual(len(pp.parse(doc(LOCAL, CLOUD))), 2)

    def test_duplicate_id(self):
        self.rejects(LOCAL, LOCAL)

    def test_unknown_kind(self):
        self.rejects({**CLOUD, "kind": "bogus"})

    def test_cloud_http_rejected(self):
        self.rejects({**CLOUD, "base_url": "http://api.y.com/v1"})

    def test_cloud_localhost_rejected(self):
        self.rejects({**CLOUD, "base_url": "http://localhost/v1"})

    def test_local_non_localhost_rejected(self):
        self.rejects({**LOCAL, "base_url": "http://192.168.1.5:1/v1"})
        self.rejects({**LOCAL, "base_url": "http://localhost.evil.com/v1"})

    def test_local_http_localhost_and_ipv6_ok(self):
        pp.parse(doc({**LOCAL, "base_url": "http://127.0.0.1:1/v1"}, {**LOCAL, "id": "z", "base_url": "http://[::1]:1/v1"}))

    def test_missing_extra_fields_and_bad_values(self):
        self.rejects({k: v for k, v in CLOUD.items() if k != "group"})
        self.rejects({**CLOUD, "extra": 1})
        self.rejects({**CLOUD, "id": "Bad Id"})
        self.rejects({**CLOUD, "secret_name": "Bad Name"})
        self.rejects({**CLOUD, "key_page_url": "http://y.com/keys"})
        self.rejects({**CLOUD, "free_tier": "yes"})
        self.rejects({**CLOUD, "group": "On this computer"})
        self.rejects({**LOCAL, "secret_name": "x_api_key"})
        self.rejects({**CLOUD, "base_url": None})

    def test_gemini_may_omit_base_url(self):
        pp.parse(doc({**CLOUD, "kind": "gemini", "base_url": None}))

    def test_bad_document_and_unreadable_file(self):
        for bad in (None, {"version": 2, "presets": []}, {"version": 1}):
            with self.assertRaises(pp.PresetError):
                pp.parse(bad)
        with self.assertRaises(pp.PresetError):
            pp.load(Path("nope.json"))


if __name__ == "__main__":
    unittest.main()
