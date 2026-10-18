"""Tes sinyal visual_aid di response_planner (Phase 153, tanpa API).

Konsep berstruktur (proses/relasi/hierarki/arsitektur) -> "required"; singkat/santai/definisi sederhana/kode/data Works -> "none".
Jalankan: python Backend/ai/test_visual_aid_planner.py
"""

import os
import unittest
from unittest import mock

from response_planner import _VISUAL_COMPLETION_CHECK, build_response_plan
from schemas import RouteResult


def plan(message: str, intent: str = "general", prefers_brief: bool = False):
    route = RouteResult(
        intent=intent, complexity="standard", needs_works_data=False, model="m", prefers_brief=prefers_brief
    )
    return build_response_plan(message=message, route=route, file_context=None)


POSITIVE = (
    # 8 prompt pengukuran 2026-10-01
    "Jelaskan cara kerja B-tree di database",
    "Bagaimana alur autentikasi JWT antara frontend dan backend?",
    "Apa bedanya Docker dan Kubernetes dan bagaimana hubungannya?",
    "Jelaskan relasi antar tabel database untuk aplikasi toko online",
    "Jelaskan alur uang dari gaji sampai tabungan dengan metode 50/30/20",
    "Apa yang terjadi dari saat saya mengetik URL di browser sampai halaman muncul?",
    "Jelaskan arsitektur aplikasi web 3-tier",
    "Jelaskan cara kerja bunga majemuk dan beda dengan bunga tunggal",
    # parafrase / tambahan
    "Bagaimana proses login OAuth bekerja?",
    "Jelaskan siklus hidup request di Kubernetes",
    "Uraikan hierarki organisasi tim engineering",
    "Apa itu B-tree?",
    "How does a load balancer work?",
    "Explain the pipeline of a CI/CD system",
    "Tolong jelaskan mekanisme DNS resolution",
)

NEGATIVE = (
    "singkat saja, apa itu API?",
    "Jelaskan B-tree secara singkat",
    "ringkas alur autentikasi JWT",
    "halo, apa kabar?",
    "Apa itu variabel dalam pemrograman?",
    "Apa itu inflasi?",
    "Tuliskan fungsi Python untuk membalik string",
    "Buatkan script bash untuk backup folder",
    "Siapa presiden pertama Indonesia?",
    "Berapa ibu kota Jepang",
    "Bandingkan harga laptop A dan B",
    "Terjemahkan ke Inggris: alur kerja tim kami",
    "Perbaiki bug pada kode ini:\n```python\ndef f(x):\n    return x+\n```",
    "Jelaskan kode ini:\n```python\nfor i in range(3):\n    print(i)\n```",
)


class VisualAidSignalTests(unittest.TestCase):
    def test_structured_concepts_require_visual(self):
        for message in POSITIVE:
            with self.subTest(message=message):
                p = plan(message)
                self.assertEqual(p.visual_aid, "required")
                self.assertIn(_VISUAL_COMPLETION_CHECK, p.completion_checks)

    def test_exceptions_have_no_visual(self):
        for message in NEGATIVE:
            with self.subTest(message=message):
                p = plan(message)
                self.assertEqual(p.visual_aid, "none")
                self.assertNotIn(_VISUAL_COMPLETION_CHECK, p.completion_checks)

    def test_casual_and_works_data_routes_have_no_visual(self):
        self.assertEqual(plan("Jelaskan alur uang bulanan saya", intent="CASUAL_CHAT").visual_aid, "none")
        self.assertEqual(plan("Jelaskan alur tugas saya minggu ini", intent="TASK_QUERY").visual_aid, "none")

    def test_learned_brief_preference_has_no_visual(self):
        self.assertEqual(plan("Jelaskan cara kerja B-tree", prefers_brief=True).visual_aid, "none")

    def test_visual_check_is_not_added_when_not_required(self):
        self.assertFalse(any("plain-text visual" in c for c in plan("Apa itu variabel?").completion_checks))

    def test_explicit_diagram_requests_leave_the_picture_to_the_artifact_rules(self):
        for message in (
            "Buatkan diagram mermaid alur login pengguna",
            "Buat diagram alur login yang bisa saya download",
            "Buatkan diagram Mermaid untuk penjelasan ini.",
        ):
            with self.subTest(message=message):
                p = plan(message)
                self.assertEqual(p.visual_aid, "none")
                self.assertNotIn(_VISUAL_COMPLETION_CHECK, p.completion_checks)

    def test_plan_version_bumped(self):
        self.assertEqual(plan("Halo").version, "3.36.0")


_depth_legacy_patch = mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})


def setUpModule():
    # Historical policy assertions remain a rollback contract; rich has its own matrix.
    _depth_legacy_patch.start()


def tearDownModule():
    _depth_legacy_patch.stop()


if __name__ == "__main__":
    unittest.main()
