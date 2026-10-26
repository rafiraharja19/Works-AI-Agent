"""Jawaban tanpa teks (model kehabisan token keluaran atau berhenti setelah tool) mendapat pemberitahuan, bukan pesan kosong."""

import unittest
from unittest import mock

from chat_pipeline.finalize import EMPTY_REPLY_NOTICE, ResponseFinalizer


def finalizer(protocol: int = 2) -> ResponseFinalizer:
    return ResponseFinalizer(protocol_version=protocol, telemetry=mock.Mock())


class EmptyReplyNoticeTests(unittest.TestCase):
    def test_empty_answer_gets_a_visible_notice_that_is_persisted(self) -> None:
        for protocol in (1, 2):
            with self.subTest(protocol=protocol):
                f = finalizer(protocol)
                events = list(f.iter_empty_notice())
                self.assertTrue(events)
                _, result = f.finalize()
                self.assertIn("did not write a reply", result.content)
                self.assertEqual(result.content.strip(), EMPTY_REPLY_NOTICE.strip())

    def test_whitespace_only_answer_counts_as_empty(self) -> None:
        f = finalizer()
        list(f.iter_accept_item("   "))
        self.assertTrue(list(f.iter_empty_notice()))

    def test_real_text_is_left_alone(self) -> None:
        f = finalizer()
        list(f.iter_accept_item("Halo."))
        self.assertEqual(list(f.iter_empty_notice()), [])
        _, result = f.finalize()
        self.assertNotIn("did not write a reply", result.content)

    def test_artifact_only_answer_is_not_empty(self) -> None:
        f = finalizer()
        list(f.iter_accept_item('<artifact type="document" title="T">isi</artifact>'))
        self.assertEqual(list(f.iter_empty_notice()), [])
        _, result = f.finalize()
        self.assertEqual(len(result.artifacts), 1)
        self.assertNotIn("did not write a reply", result.content)

    def test_images_actions_and_halts_are_not_empty(self) -> None:
        for attribute, value in (("collected_images", [{"image_url": "x"}]), ("pending_operations", [{"op": "a"}]), ("tool_artifacts", [object()])):
            with self.subTest(attribute=attribute):
                f = finalizer()
                setattr(f, attribute, value)
                self.assertEqual(list(f.iter_empty_notice()), [])

    def test_halted_answer_is_not_empty(self) -> None:
        with mock.patch.object(ResponseFinalizer, "halted", new_callable=mock.PropertyMock, return_value=True):
            self.assertEqual(list(finalizer().iter_empty_notice()), [])

    def test_notice_is_not_added_twice(self) -> None:
        f = finalizer()
        list(f.iter_empty_notice())
        self.assertEqual(list(f.iter_empty_notice()), [])


if __name__ == "__main__":
    unittest.main()
