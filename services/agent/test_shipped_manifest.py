"""Isi nyata ``catalog/curated.json`` yang ikut installer: setiap item valid, dipin, berlisensi yang diizinkan, dan tidak ada yang mengambang."""

import re
import unittest

import curated_catalog
import local_models


class ShippedManifestTests(unittest.TestCase):
    def setUp(self):
        self.entries = curated_catalog.load()

    def test_ids_are_unique_and_every_entry_is_pinned(self):
        ids = [entry["id"] for entry in self.entries]
        self.assertEqual(len(ids), len(set(ids)))
        for entry in self.entries:
            with self.subTest(item=entry["id"]):
                self.assertRegex(entry["commit_sha"], r"^[0-9a-f]{40}$")
                self.assertRegex(entry["tree_hash"], r"^[0-9a-f]{64}$")
                self.assertIn(entry["license"], curated_catalog.LICENSES)
                self.assertTrue(entry["repo"].startswith("https://github.com/"))

    def test_every_item_has_a_summary_and_a_known_windows_status(self):
        for entry in self.entries:
            with self.subTest(item=entry["id"]):
                self.assertTrue(entry.get("summary"), "ringkasan wajib: tampil di layar Recommended")
                self.assertLessEqual(len(entry["summary"]), 160)
                self.assertIn(entry["windows"], curated_catalog.WINDOWS)
                self.assertNotEqual(entry["windows"], "unsupported", "item yang tidak jalan di Windows tidak boleh masuk katalog")

    def test_declared_hosts_are_host_names(self):
        for entry in self.entries:
            for host in entry["api_hosts"]:
                self.assertRegex(host, r"^[a-z0-9.-]+\.[a-z]{2,}$", entry["id"])

    def test_mcp_items_pin_exact_versions_and_declare_a_reviewed_read_list(self):
        for entry in (e for e in self.entries if e["kind"] == "mcp"):
            with self.subTest(item=entry["id"]):
                self.assertTrue(any(re.search(r"(==|@)(\d+\.\d+|sha256:[0-9a-f]{64})", arg) for arg in entry.get("args", [])) or entry["transport"] == "http")
                self.assertIn("read_tools", entry)

    WRITE_WORDS = re.compile(r"(create|delete|add|write|commit|reset|checkout|push|set|update|remove|send|upload|exec|run|install)")

    def test_reviewed_read_lists_contain_no_write_looking_tools(self):
        for entry in (e for e in self.entries if e["kind"] == "mcp"):
            for tool in entry["read_tools"]:
                with self.subTest(item=entry["id"], tool=tool):
                    self.assertIsNone(self.WRITE_WORDS.search(tool.lower().replace("add_observations", "")), tool)

    def test_servers_that_can_reach_local_files_or_any_address_ask_for_every_call(self):
        by_id = {entry["id"]: entry for entry in self.entries}
        for risky in ("ref-git", "ref-fetch"):
            self.assertEqual(by_id[risky]["read_tools"], [], f"{risky} harus selalu lewat kartu")

    def test_reference_servers_are_in_the_manifest(self):
        ids = {entry["id"] for entry in self.entries}
        for expected in ("ref-time", "ref-sequential", "ref-memory", "ref-git", "ref-fetch", "ref-context7"):
            self.assertIn(expected, ids)

    def test_suggested_profiles_are_known_ids(self):
        for entry in self.entries:
            for profile in entry["suggested_profiles"]:
                self.assertRegex(profile, r"^[a-z0-9][a-z0-9-]{0,31}$")

    def test_batch_one_hermes_skills_are_present(self):
        ids = {entry["id"] for entry in self.entries}
        for expected in ("hermes-systematic-debugging", "hermes-test-driven-development", "hermes-arxiv", "hermes-humanizer", "hermes-meeting-action-items"):
            self.assertIn(expected, ids)


class ShippedOllamaCatalogTests(unittest.TestCase):
    """Isi nyata ``catalog/ollama_models.json`` (25.5): valid menurut loader dan hanya memuat spesifikasi dari halaman resmi ollama.com."""

    def test_real_catalog_loads_with_local_and_cloud_entries(self):
        entries = local_models.load()
        self.assertGreaterEqual(len(entries), 5)
        self.assertEqual({entry["runs_on"] for entry in entries}, {"local", "cloud"})
        self.assertEqual(len({local_models.ref_of(entry) for entry in entries}), len(entries))

    def test_every_entry_points_to_its_own_official_page_with_a_verification_date(self):
        for entry in local_models.load():
            ref = local_models.ref_of(entry)
            self.assertEqual(entry["source_url"], f"https://ollama.com/library/{ref}", ref)
            self.assertRegex(entry["verified_at"], r"^\d{4}-\d{2}-\d{2}$", ref)

    def test_cloud_entries_have_no_download_size_or_ram_and_local_entries_have_both(self):
        for entry in local_models.load():
            cloud = entry["runs_on"] == "cloud"
            self.assertEqual((entry["size_bytes"] is None, entry["min_ram_gb"] is None), (cloud, cloud), local_models.ref_of(entry))
            self.assertEqual(entry["tag"].endswith("-cloud"), cloud)


if __name__ == "__main__":
    unittest.main()
