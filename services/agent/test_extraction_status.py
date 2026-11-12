"""Fase 21.2 (AB-14-01): status ekstraksi yang dinegasikan tidak boleh dibaca sebagai 'terkonfirmasi'."""

import unittest

import file_extraction as fe


class NormalizeStatusTests(unittest.TestCase):
    def test_plain_confirmations_still_work(self):
        for text in ("confirmed", "Terkonfirmasi", "pasti", "jelas", "terbaca", "ok", "✅", "**valid**", "Jelas (angka tercetak)"):
            self.assertEqual(fe.normalize_status(text), fe.STATUS_CONFIRMED, text)

    def test_negated_confirmations_are_uncertain_not_confirmed(self):
        for text in ("tidak jelas", "Tidak pasti", "belum terkonfirmasi", "kurang jelas", "sulit terbaca", "not confirmed", "unconfirmed", "not clear", "bukan valid", "non-valid", "not ok"):
            self.assertNotEqual(fe.normalize_status(text), fe.STATUS_CONFIRMED, text)

    def test_unreadable_and_uncertain_aliases_unchanged(self):
        self.assertEqual(fe.normalize_status("tidak terbaca"), fe.STATUS_UNREADABLE)
        self.assertEqual(fe.normalize_status("unreadable"), fe.STATUS_UNREADABLE)
        self.assertEqual(fe.normalize_status("perlu konfirmasi"), fe.STATUS_UNCERTAIN)

    def test_unknown_text_stays_unknown(self):
        self.assertIsNone(fe.normalize_status(""))
        self.assertIsNone(fe.normalize_status("selesai diperiksa kemarin"))


if __name__ == "__main__":
    unittest.main()
