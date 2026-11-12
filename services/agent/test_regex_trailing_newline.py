"""Fase 21.1 (keluarga regex `$`): `re.match(...$)` menerima newline di akhir; semua pola identitas/host/path memakai `\\Z`."""

import unittest

import remote_access
import request_context
import secret_store
import tool_net
from supervisor import gates, registry


class TrailingNewlineTests(unittest.TestCase):
    def test_tool_net_hosts(self):
        self.assertIsNotNone(tool_net.HOST_RE.match("api.example.com"))
        self.assertIsNone(tool_net.HOST_RE.match("metadata.google.internal\n"))
        with self.assertRaises(tool_net.ToolNetError):
            tool_net.valid_hosts(["metadata.google.internal\n"])
        with self.assertRaises(tool_net.ToolNetError):
            tool_net.valid_hosts(["printer.local\n"])

    def test_supervisor_gate_patterns(self):
        self.assertIsNotNone(gates.HOST_RE.match("api.example.com"))
        for pattern, good in ((gates.HOST_RE, "api.example.com"), (gates.ENV_RE, "API_KEY"), (gates.FUNCTION_NAME_RE, "do_work"), (gates.CALLABLE_RE, "mod:func")):
            self.assertIsNotNone(pattern.match(good), good)
            self.assertIsNone(pattern.match(good + "\n"), good)

    def test_registry_patterns(self):
        self.assertIsNotNone(registry.NAME_RE.match("my-tool"))
        self.assertIsNone(registry.NAME_RE.match("my-tool\n"))
        self.assertIsNone(registry.HASH_RE.match("a" * 64 + "\n"))

    def test_secret_names(self):
        self.assertIsNotNone(secret_store.NAME_RE.match("api_key"))
        self.assertIsNone(secret_store.NAME_RE.match("api_key\n"))

    def test_remote_allowlist_and_request_ids(self):
        self.assertTrue(remote_access.is_allowed("GET", "/api/conversations"))
        self.assertFalse(remote_access.is_allowed("GET", "/api/conversations\n"))
        self.assertIsNone(request_context._VALID_ID.match("abcdefgh12\n"))
        self.assertNotEqual(request_context.resolve_request_id("abcdefgh12\n"), "abcdefgh12\n")


if __name__ == "__main__":
    unittest.main()
