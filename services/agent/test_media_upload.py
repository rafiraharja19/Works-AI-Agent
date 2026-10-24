"""Lampiran audio/video (15.2-d): batas 25 MB per berkas media, 10 MB untuk lainnya, dan waktu tunggu pemrosesan lebih panjang."""

import unittest
from types import SimpleNamespace

import file_extraction
import upload_limits as limits
from upload_limits import UploadLimitError, validate_uploads

MB = 1024 * 1024


def upload(name, content_type, size):
    return SimpleNamespace(filename=name, content_type=content_type, size=size)


class MediaLimitTests(unittest.TestCase):
    def test_media_is_recognised_by_mime_or_extension(self):  # C12-16
        for item in (upload("a.mp3", "audio/mpeg", 1), upload("b.mp4", "video/mp4", 1), upload("c.M4A", None, 1), upload("d.webm", "application/octet-stream", 1), upload("e.bin", "audio/ogg", 1)):
            self.assertTrue(limits.is_media_upload(item), item.filename)
        for item in (upload("a.pdf", "application/pdf", 1), upload("b.png", "image/png", 1), upload("c.txt", "text/plain", 1), upload("d", None, 1)):
            self.assertFalse(limits.is_media_upload(item), item.filename)

    def test_media_may_be_up_to_25_mb_and_other_files_stay_at_10_mb(self):  # C12-16
        validate_uploads([upload("rapat.mp3", "audio/mpeg", 25 * MB), upload("klip.mp4", "video/mp4", 20 * MB)])
        with self.assertRaises(UploadLimitError) as media:
            validate_uploads([upload("besar.mp4", "video/mp4", 25 * MB + 1)])
        self.assertEqual((media.exception.status_code, media.exception.detail["code"], media.exception.detail["max_bytes"]), (413, "file_too_large", limits.MAX_MEDIA_FILE_BYTES))
        self.assertEqual(limits.MAX_MEDIA_FILE_BYTES, 25 * MB)
        with self.assertRaises(UploadLimitError) as other:
            validate_uploads([upload("laporan.pdf", "application/pdf", 11 * MB)])
        self.assertEqual(other.exception.detail["max_bytes"], limits.MAX_UPLOAD_FILE_BYTES)

    def test_empty_media_and_too_many_files_are_still_refused(self):  # C12-16
        with self.assertRaises(UploadLimitError) as caught:
            validate_uploads([upload("kosong.mp3", "audio/mpeg", 0)])
        self.assertEqual(caught.exception.detail["code"], "file_empty")
        with self.assertRaises(UploadLimitError) as caught:
            validate_uploads([upload(f"{i}.mp3", "audio/mpeg", 1) for i in range(limits.MAX_FILES_PER_MESSAGE + 1)])
        self.assertEqual(caught.exception.detail["code"], "too_many_files")

    def test_the_request_cap_leaves_room_for_one_media_file_plus_a_regular_one(self):  # C12-16
        self.assertGreaterEqual(limits.MAX_UPLOAD_REQUEST_BYTES, limits.MAX_MEDIA_FILE_BYTES + limits.MAX_UPLOAD_FILE_BYTES)


class ProcessingWaitTests(unittest.TestCase):
    def test_media_gets_a_longer_wait_for_gemini_processing(self):  # C12-16
        audio = SimpleNamespace(mime_type="audio/mpeg")
        video = SimpleNamespace(mime_type="video/mp4")
        pdf = SimpleNamespace(mime_type="application/pdf")
        self.assertEqual(file_extraction.ready_attempts([pdf]), 10)
        self.assertEqual(file_extraction.ready_attempts([pdf, audio]), file_extraction.MEDIA_READY_ATTEMPTS)
        self.assertEqual(file_extraction.ready_attempts([video]), file_extraction.MEDIA_READY_ATTEMPTS)
        self.assertEqual(file_extraction.ready_attempts([]), 10)
        self.assertGreaterEqual(file_extraction.MEDIA_READY_ATTEMPTS, 60)

    def test_a_video_still_processing_after_the_wait_is_reported_as_unreadable(self):
        state = SimpleNamespace(name="PROCESSING")
        ref = SimpleNamespace(name="files/x", display_name="klip.mp4", state=state, mime_type="video/mp4")
        sleeps = []
        failed = file_extraction.wait_until_readable([ref], lambda name: ref, attempts=3, sleep=sleeps.append)
        self.assertEqual((failed, len(sleeps)), (["klip.mp4"], 3))


if __name__ == "__main__":
    unittest.main()
