"""34.9: lampiran Grab/Draw (konten web) menandai giliran tercemar lewat gerbang asal 22.1-a; tidak bisa lolos sebagai teks tepercaya."""

import asyncio
import unittest
from unittest import mock

from channels import layer
from routers import chat_stream
import untrusted

_FORM = dict(
    message="", conversation_id=None, incognito="false", history="[]", files=[], file_url=None, file_references=None, user_name="U",
    repair_hint=None, regenerate_of=None, edit_of=None, side_chat_of=None, side_chat_id=None, side_anchor=None, side_history=None,
    model=None, x_response_protocol=None, web_origin=None,
)


class WebAttachmentTaintTests(unittest.TestCase):
    def test_marker_taints(self):
        self.assertEqual(untrusted.web_attachment_taint('{"url":"https://a.test"}', "hi"), "web:attachment")

    def test_tagged_block_taints_even_without_marker(self):
        for text in ("<untrusted_web_content source=x>a</untrusted_web_content>", "< UNTRUSTED_WEB_CONTENT >", "x </untrusted_web_content>"):
            self.assertEqual(untrusted.web_attachment_taint(None, text), "web:attachment")

    def test_plain_message_not_tainted(self):
        for origin, text in ((None, "hello"), ("", "hello"), ("  ", None), (5, "hello")):
            self.assertIsNone(untrusted.web_attachment_taint(origin, text))

    def test_source_counts_as_web_taint(self):
        self.assertTrue(untrusted._is_taint_source(untrusted.WEB_ATTACHMENT_SOURCE))

    def test_route_passes_taint_to_run(self):
        for form, expected in (({"web_origin": '{"url":"https://a.test"}'}, "web:attachment"), ({"message": "<untrusted_web_content>x"}, "web:attachment"), ({"message": "plain"}, None)):
            start = mock.AsyncMock(side_effect=RuntimeError("stop"))
            with mock.patch.object(layer, "start_chat", start), mock.patch.object(chat_stream, "_prepare_chat_stream", return_value={}), mock.patch.object(
                chat_stream, "_cleanup_chat_preparation"
            ):
                with self.assertRaises(RuntimeError):
                    asyncio.run(chat_stream.chat_stream(mock.Mock(), **{**_FORM, **form}))
            self.assertEqual(start.call_args.kwargs.get("tainted_by"), expected)


if __name__ == "__main__":
    unittest.main()


class AttachmentContentScanTests(unittest.TestCase):
    """Penanda web_origin bisa hilang (mis. draf dipulihkan setelah muat ulang); blok bertag di isi lampiran tetap mencemari."""

    @staticmethod
    def _scan(data: bytes, chunk_size: int = 1 << 20) -> tuple[bool, bytes]:
        import io

        dst = io.BytesIO()
        return untrusted.copy_scanning_web_tag(io.BytesIO(data), dst, chunk_size), dst.getvalue()

    def test_tagged_md_detected_and_copied_intact(self):
        data = b"# Grab\n<untrusted_web_content source=https://a.test>x</untrusted_web_content>"
        self.assertEqual(self._scan(data), (True, data))

    def test_plain_md_not_detected(self):
        self.assertFalse(self._scan(b"# notes\nnothing here")[0])

    def test_tag_split_across_chunks_detected(self):
        data = b"a" * 30 + b"<untrusted_web_content>" + b"b" * 30
        self.assertTrue(self._scan(data, chunk_size=40)[0])

    def test_binary_not_scanned(self):
        self.assertFalse(self._scan(b"\x89PNG\x00\x00<untrusted_web_content>")[0])

    def test_prepare_file_contexts_flags_tagged_upload(self):
        import io
        from fastapi import UploadFile
        from chat_pipeline import files as chat_files

        for body, expected in ((b"<untrusted_web_content>x</untrusted_web_content>", True), (b"plain notes", False)):
            upload = UploadFile(file=io.BytesIO(body), filename="grab.md", headers={"content-type": "text/markdown"})
            with mock.patch.object(chat_files, "_upload_or_local_ref", return_value=mock.Mock()):
                refs, contexts, paths = chat_files.prepare_file_contexts(files=[upload])
            try:
                self.assertEqual(contexts[0].web_tagged, expected)
            finally:
                for path in paths:
                    chat_files.cleanup_temp_file(path)

    def test_route_taints_from_tagged_attachment_without_marker(self):
        for flag, expected in ((True, "web:attachment"), (False, None)):
            prepared = {"file_context": mock.Mock(web_tagged=flag)}
            start = mock.AsyncMock(side_effect=RuntimeError("stop"))
            with mock.patch.object(layer, "start_chat", start), mock.patch.object(chat_stream, "_prepare_chat_stream", return_value=prepared), mock.patch.object(
                chat_stream, "_cleanup_chat_preparation"
            ):
                with self.assertRaises(RuntimeError):
                    asyncio.run(chat_stream.chat_stream(mock.Mock(), **{**_FORM, "message": "plain"}))
            self.assertEqual(start.call_args.kwargs["tainted_by"], expected)
