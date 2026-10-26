"""15.8-g layar Tools: daftar semua tool dan pengajuan tool dari form lewat jalur create_tool yang sama dengan agent."""

import asyncio
import json
import re
import unittest
from unittest import mock

from fastapi import HTTPException
from pydantic import ValidationError

import mcp_manager
import remote_access
import tool_authoring
import tools_catalog
from routers import tools_catalog as router
from store import db, skill_requests
from supervisor import registry
from test_mcp_lazy import make_manager

CODE = "def add(a: int, b: int) -> int:\n    return a + b\n"
TESTS = "import unittest\nimport server\n\n\nclass T(unittest.TestCase):\n    def test_add(self):\n        self.assertEqual(server.add(1, 2), 3)\n"


def form(**over):
    return {"name": "adder", "description": "Add two integers.", "code": CODE, "tests": TESTS, "functions": ["add"], **over}


class CatalogCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)


class ListTests(CatalogCase):
    def test_builtin_mcp_and_authored_tools_are_listed_with_tier_and_status(self):
        manager = make_manager(3)
        sample = [{"name": "adder", "kind": "tool", "created_at": "x", "versions": [{"version": 2, "status": "active"}, {"version": 1, "status": "retired"}]},
                  {"name": "waiter", "kind": "tool", "created_at": "x", "versions": [{"version": 1, "status": "pending"}]},
                  {"name": "some-skill", "kind": "skill", "created_at": "x", "versions": []}]
        with mock.patch.object(mcp_manager, "manager", manager), mock.patch.object(registry, "list_all", return_value=sample):
            result = tools_catalog.list_all()
        items = {item["name"]: item for item in result["items"]}
        self.assertEqual((items["read_file"]["source"], items["read_file"]["tier"], items["read_file"]["approval"]), ("builtin", "read", False))
        self.assertEqual((items["run_shell"]["tier"], items["run_shell"]["approval"]), ("exec", True))
        self.assertEqual(items["gh__op01"]["source"], "mcp")
        self.assertEqual((items["adder"]["source"], items["adder"]["status"], items["adder"]["detail"]), ("authored", "active", "Version 2"))
        self.assertEqual(items["waiter"]["status"], "waiting")
        self.assertNotIn("some-skill", items)
        self.assertEqual(result["counts"]["authored"], 2)
        self.assertGreaterEqual(result["counts"]["builtin"], 10)

    def test_no_indonesian_text_reaches_the_screen(self):
        with mock.patch.object(mcp_manager, "manager", make_manager(1)), mock.patch.object(registry, "list_all", return_value=[]):
            texts = " ".join(f"{item['description']} {item['detail']}" for item in tools_catalog.list_all()["items"]).lower()
        for word in ("cari", "baca", "tulis", "jalankan", "daftar isi", "persetujuan", "folder yang diizinkan", "selalu butuh"):
            self.assertNotRegex(texts, rf"\b{re.escape(word)}\b")


class SubmitTests(CatalogCase):
    def test_the_form_goes_through_the_same_create_tool_path_as_the_agent(self):
        with mock.patch.object(tool_authoring, "_submit", wraps=tool_authoring._submit) as spy:
            result = tools_catalog.submit_from_form(form())
        self.assertEqual(spy.call_args.args[1], "create")
        self.assertTrue(result["ok"])
        request = skill_requests.open_for("adder")
        self.assertIsNotNone(request)
        self.assertEqual(request["kind"], "create")

    def test_the_agent_and_the_form_produce_the_same_request(self):
        via_agent = tool_authoring.dispatch("create_tool", form(name="adder-agent"))
        via_form = tools_catalog.submit_from_form(form(name="adder-form"))
        self.assertEqual({key for key in via_agent if key != "request_id"}, {key for key in via_form if key != "request_id"})
        a, b = skill_requests.open_for("adder-agent"), skill_requests.open_for("adder-form")
        self.assertEqual((a["kind"], a["item_kind"], a["status"]), (b["kind"], b["item_kind"], b["status"]))

    def test_nothing_is_activated_by_submitting(self):
        tools_catalog.submit_from_form(form())
        self.assertEqual([item for item in registry.list_all() if item["name"] == "adder"], [])

    def test_the_same_gates_reject_bad_forms(self):
        for bad, code in (
            (form(name="Bad Name"), "invalid_arguments"),
            (form(functions=["Not-A-Function"]), "invalid_arguments"),
            (form(code="   "), "invalid_arguments"),
            (form(requirements=["requests>=2"]), "invalid_arguments"),
        ):
            with self.subTest(name=bad["name"], code=code):
                with self.assertRaises(tools_catalog.ToolFormError) as raised:
                    tools_catalog.submit_from_form(bad)
                self.assertEqual(raised.exception.code, code)

    def test_an_open_request_blocks_a_second_one(self):
        tools_catalog.submit_from_form(form())
        with self.assertRaises(tools_catalog.ToolFormError) as raised:
            tools_catalog.submit_from_form(form())
        self.assertEqual(raised.exception.code, "request_open")

    def test_the_daily_limit_applies_to_the_form_too(self):
        with mock.patch.object(skill_requests, "count_last_day", return_value=skill_requests.MAX_PER_DAY):
            with self.assertRaises(tools_catalog.ToolFormError) as raised:
                tools_catalog.submit_from_form(form())
        self.assertEqual(raised.exception.code, "limit_reached")

    def test_the_form_is_audited_as_the_user(self):
        tools_catalog.submit_from_form(form())
        self.assertTrue(any(row["tool"] == "tool_form" and row["actor"] == "user" for row in db.rows("SELECT tool, actor FROM audit_log")))


class RouteTests(CatalogCase):
    def test_catalog_and_submit_routes(self):
        listing = asyncio.run(router.get_tools_catalog())
        self.assertIn("items", listing)
        accepted = asyncio.run(router.submit_tool(router.ToolForm(**form())))
        self.assertTrue(accepted["ok"])
        with self.assertRaises(HTTPException) as dup:
            asyncio.run(router.submit_tool(router.ToolForm(**form())))
        self.assertEqual(dup.exception.status_code, 409)
        with mock.patch.object(skill_requests, "count_last_day", return_value=skill_requests.MAX_PER_DAY):
            with self.assertRaises(HTTPException) as limited:
                asyncio.run(router.submit_tool(router.ToolForm(**form(name="other"))))
        self.assertEqual(limited.exception.status_code, 429)

    def test_unknown_fields_and_oversized_code_are_rejected_before_the_gates(self):
        with self.assertRaises(ValidationError):
            router.ToolForm(**form(auto_approve=True))
        with self.assertRaises(ValidationError):
            router.ToolForm(**form(code="x" * (tool_authoring.MAX_CODE_CHARS + 1)))
        with self.assertRaises(ValidationError):
            router.ToolForm(**form(timeout_seconds=9999))

    def test_not_reachable_remotely(self):
        for method, path in (("GET", "/api/tools-catalog"), ("POST", "/api/tools-catalog/authored")):
            self.assertFalse(remote_access.is_allowed(method, path))
        self.assertNotIn("auto_approve", json.dumps(router.ToolForm.model_json_schema()))


if __name__ == "__main__":
    unittest.main()
