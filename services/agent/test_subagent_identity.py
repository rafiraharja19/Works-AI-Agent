"""14b-L L1.1: ikon/tint profil subagen (daftar bersama UI) dan pemetaan peran untuk 30 profil bawaan."""

import json
import unittest
from pathlib import Path

from test_subagents import DbCase

from store import subagents as store

ROOT = Path(__file__).resolve().parents[2]
SHARED = json.loads((ROOT / "apps" / "ui" / "src" / "lib" / "subagent-icons.json").read_text(encoding="utf-8"))
FINAL = json.loads((ROOT / "docs" / "design" / "profil-subagen-final.json").read_text(encoding="utf-8"))["profiles"]


class IdentityTests(DbCase):
    def test_shared_list_has_50_icons_and_5_tints(self):
        self.assertEqual((len(SHARED["icons"]), len(set(SHARED["icons"]))), (50, 50))
        self.assertEqual(set(store.PROFILE_TINTS), {"neutral", "blue", "green", "amber", "violet"})
        self.assertTrue(set(SHARED["icons"]) <= set(store.PROFILE_ICONS))

    def test_validation_rejects_unknown_icon_and_tint(self):
        store.create_profile("baru", {"name": "Baru", "instruction": "x", "icon": "rocket", "tint": "amber"})
        self.assertEqual(store.get_profile("baru")["icon"], "rocket")
        for bad in ({"icon": "skull"}, {"tint": "red"}, {"tint": "#ff0000"}):
            with self.assertRaises(store.SubagentConfigError):
                store.update_profile("baru", bad)

    def test_thirty_profiles_get_distinct_role_icons_and_owner_choice_survives(self):
        for p in FINAL:
            if store.get_profile(p["id"]):
                store.delete_profile(p["id"])
            store.create_profile(p["id"], {k: v for k, v in p.items() if k != "id"})
        store.update_profile("analis-kode", {"icon": "star", "tint": "green"})  # pilihan pemilik
        store.ensure_defaults()
        got = {p["id"]: (p["icon"], p["tint"]) for p in store.list_profiles()}
        self.assertEqual(len(FINAL), 30)
        self.assertEqual(got["analis-kode"], ("star", "green"))
        self.assertEqual(got["peneliti"], ("search", "blue"))
        others = [got[p["id"]] for p in FINAL if p["id"] != "analis-kode"]
        self.assertTrue(all(i != "bot" and i in SHARED["icons"] for i, _ in others))
        self.assertEqual(len({i for i, _ in others}), 29)
        custom = store.create_profile("milikku", {"name": "Milikku", "instruction": "x"})
        store.ensure_defaults()
        self.assertEqual((store.get_profile(custom["id"])["icon"], store.get_profile("milikku")["tint"]), ("bot", "neutral"))


if __name__ == "__main__":
    unittest.main()
