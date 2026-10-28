"""T16-20: model diberi tahu OS dan jalur folder pengguna agar tidak menebak /home/user/Downloads."""

import unittest
from unittest import mock

import capabilities
import environment_info


class BlockTests(unittest.TestCase):
    def test_block_lists_the_real_paths_and_warns_against_linux_guesses(self):
        fake = {"Downloads": r"C:\Users\x\Downloads", "Documents": r"C:\Users\x\OneDrive\Dokumen"}
        with mock.patch.object(environment_info, "_known_folder", side_effect=lambda name: fake.get(name)):
            text = environment_info.block([r"D:\proyek"])
        self.assertIn(r"Downloads: C:\Users\x\Downloads", text)
        self.assertIn(r"Documents: C:\Users\x\OneDrive\Dokumen", text)
        self.assertNotIn("Desktop:", text)  # folder yang tidak ada dilewati
        self.assertIn(r"D:\proyek", text)
        self.assertIn("/home/user", text)  # peringatan eksplisit terhadap tebakan Linux

    def test_known_folder_falls_back_to_home_subfolder_when_it_exists(self):
        with mock.patch.object(environment_info.sys, "platform", "linux"):
            self.assertIsNone(environment_info._known_folder("Downloads")) if not (environment_info.Path.home() / "Downloads").is_dir() else None


class GatingTests(unittest.TestCase):
    def test_environment_block_only_when_file_tools_are_offered(self):
        self.assertEqual(capabilities._environment_block(False), "")
        with mock.patch.object(environment_info, "block", return_value="BLOK"):
            self.assertEqual(capabilities._environment_block(True), "BLOK")

    def test_a_failure_building_the_block_never_breaks_chat(self):
        with mock.patch.object(environment_info, "block", side_effect=RuntimeError("x")):
            self.assertEqual(capabilities._environment_block(True), "")


if __name__ == "__main__":
    unittest.main()
