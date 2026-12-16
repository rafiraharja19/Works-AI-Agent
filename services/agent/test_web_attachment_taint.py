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
