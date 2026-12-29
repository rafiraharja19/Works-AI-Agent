"""31e.11b1: rute pemilik untuk semat, riwayat, dan Until (ingatan umum, baris MEMORY Bot, catatan Team)."""

import os
import re
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import agent_memory
import main
import remote_access
from store import bot_teams, bots, db
from test_memory_curator import CuratorCase

FUTURE = "2999-01-01"


def channel_client(channel):
    async def app(scope, receive, send):
        await main.app({**scope, "works_channel": channel}, receive, send)

    return TestClient(app, base_url="http://127.0.0.1")


class Case(CuratorCase):
    def setUp(self):
        super().setUp()
        local = mock.patch.dict(os.environ, {"WORKS_DISABLE_LOCAL_ACCESS": "1"})
        local.start()
        self.addCleanup(local.stop)
        self.api = TestClient(main.app, base_url="http://127.0.0.1")
        self.team = bot_teams.create_team("coding", "Coding")["id"]
        self.other_team = bot_teams.create_team("study", "Study")["id"]
        self.bot = bots.create_bot(self.team, "forge", "Forge", memory="- Uses pnpm.\n- Port 8137.", doc_source="owner")["id"]
        self.other_bot = bots.create_bot(self.other_team, "sage", "Sage", memory="- Uses pnpm.", doc_source="owner")["id"]
        bot_teams.set_team_notes(self.team, "Releases on Friday.\nShots in docs.")
        bot_teams.set_team_notes(self.other_team, "Releases on Friday.")

    def get(self, url, status=200):
        response = self.api.get(url)
        self.assertEqual(status, response.status_code, response.text)
        return response.json()

    def call(self, method, url, status=200, **kwargs):
        response = self.api.request(method, url, **kwargs)
        self.assertEqual(status, response.status_code, response.text)
        return response.json()


class GeneralMemoryTests(Case):
    def listed(self):
        return {m["id"]: m for m in self.get("/api/memories")["memories"]}

    def test_list_carries_pin_profile_origin_expiry_and_version_count(self):
        preference = self.memory("Call me Alex.", source="user", kind="preference")
        outside = self.memory("Trial laptop is a ThinkPad.", kind="preference")
        rows = self.listed()
        self.assertEqual(
            {"pinned": False, "in_profile": True, "origin": rows[preference]["origin"], "expires_at": None, "version_count": 1},
            {k: rows[preference][k] for k in ("pinned", "in_profile", "origin", "expires_at", "version_count")},
        )
        self.assertFalse(rows[outside]["in_profile"])  # asal belum dipercaya: tidak selalu dikirim

    def test_in_profile_is_exactly_what_the_profile_sends(self):
        for number in range(60):  # melampaui batas token profil
            self.memory(f"Preference number {number} " + "x" * 80, source="user", kind="preference")
        rows = self.listed()
        sent = agent_memory.profile()[1]
        self.assertTrue(0 < len(sent) < len(rows))
        self.assertEqual(sent, {i for i, m in rows.items() if m["in_profile"]})

    def test_nothing_is_in_profile_when_memory_is_not_injected(self):
        preference = self.memory("Call me Alex.", source="user", kind="preference")
        with mock.patch.dict(os.environ, {"WORKS_MEMORY_AUTOINJECT": "off"}):
            self.assertFalse(self.listed()[preference]["in_profile"])

    def test_pin_and_unpin(self):
        outside = self.memory("Trial laptop is a ThinkPad.")
        self.assertTrue(self.call("PUT", f"/api/memories/{outside}/pin")["pinned"])
        self.assertEqual((True, True), (self.listed()[outside]["pinned"], self.listed()[outside]["in_profile"]))
        self.assertFalse(self.call("DELETE", f"/api/memories/{outside}/pin")["pinned"])
        self.assertFalse(self.listed()[outside]["pinned"])
        self.call("PUT", "/api/memories/missing/pin", 404)

    def test_pin_follows_edit_replacement_and_restore(self):
        old = self.memory("I use npm.", source="user")
        self.call("PUT", f"/api/memories/{old}/pin")
        self.call("PATCH", f"/api/memories/{old}", json={"content": "I use npm daily."})
        self.assertTrue(self.listed()[old]["pinned"])
        new = self.memory("I use pnpm.", source="user")
        agent_memory.supersede(old, new)
        self.assertEqual({new: (True, 2)}, {i: (m["pinned"], m["version_count"]) for i, m in self.listed().items()})
        self.call("PUT", f"/api/memories/{old}/pin", 404)  # versi lama tidak disemat
        self.call("POST", f"/api/memories/{old}/restore")
        self.assertEqual({old: (True, 2)}, {i: (m["pinned"], m["version_count"]) for i, m in self.listed().items()})

    def test_until_can_be_changed_and_removed(self):
        memory_id = self.memory("Exam week: short answers.", source="user", kind="preference")
        changed = self.call("PUT", f"/api/memories/{memory_id}/until", json={"expires_at": FUTURE})
        self.assertTrue(changed["expires_at"].startswith("2999-01-01") or changed["expires_at"].startswith("2998-12-31"))
        self.assertIsNone(self.call("PUT", f"/api/memories/{memory_id}/until", json={"expires_at": None})["expires_at"])
        self.call("PUT", f"/api/memories/{memory_id}/until", 400, json={"expires_at": "2000-01-01"})
        self.call("PUT", f"/api/memories/{memory_id}/until", 400, json={"expires_at": "next week"})
        self.call("PUT", f"/api/memories/{memory_id}/until", 422, json={})
        self.call("PUT", "/api/memories/missing/until", 404, json={"expires_at": None})


class LineCases:
    """Perilaku yang sama untuk baris MEMORY Bot dan catatan Team; subkelas memberi alamat dan isi awal."""

    first: str
    second: str

    def base(self, other=False):
        raise NotImplementedError

    def stored(self):
        raise NotImplementedError

    def lines(self, other=False):
        return self.get(self.base(other))

    def key(self, text, other=False):
        return next(line["key"] for line in self.lines(other)["lines"] if line["text"] == text)

    def change(self, method, path, status=200, *, version=None, **body):
        version = self.lines()["version"] if version is None else version
        if method == "DELETE":
            return self.call(method, f"{self.base()}{path}?expected_version={version}", status)
        return self.call(method, self.base() + path, status, json={**body, "expected_version": version})

    def test_list_add_edit_forget(self):
        self.assertEqual([self.first, self.second], [line["text"] for line in self.lines()["lines"]])
        self.change("POST", "", 201, text="A new line.")
        self.change("PUT", f"/{self.key('A new line.')}", text="A newer line.")
        self.assertEqual([self.first, self.second, "A newer line."], [line["text"] for line in self.lines()["lines"]])
        self.change("DELETE", f"/{self.key('A newer line.')}")
        self.assertEqual(self.original, self.stored())

    def test_pin_stays_on_the_edited_text_and_leaves_with_forget(self):
        self.call("PUT", f"{self.base()}/{self.key(self.first)}/pin")
        self.change("PUT", f"/{self.key(self.first)}", text="Changed text.")
        self.assertEqual([("Changed text.", True), (self.second, False)], [(x["text"], x["pinned"]) for x in self.lines()["lines"]])
        self.assertEqual(1, len(agent_memory.pinned_keys(*self.scope)))
        self.change("DELETE", f"/{self.key('Changed text.')}")
        self.assertEqual(set(), agent_memory.pinned_keys(*self.scope))

    def test_unpin(self):
        key = self.key(self.first)
        self.call("PUT", f"{self.base()}/{key}/pin")
        self.call("DELETE", f"{self.base()}/{key}/pin")
        self.assertFalse(self.lines()["lines"][0]["pinned"])
        self.call("PUT", f"{self.base()}/{'0' * 64}/pin", 404)

    def test_a_stale_version_never_overwrites(self):
        key, version = self.key(self.first), self.lines()["version"]
        self.change("PUT", f"/{key}", text="Edited elsewhere.")
        before = self.stored()
        self.change("PUT", f"/{key}", 409, version=version, text="Mine.")
        self.change("DELETE", f"/{self.key(self.second)}", 409, version=version)
        self.change("POST", "", 409, version=version, text="Mine.")
        self.assertEqual(before, self.stored())

    def test_one_line_only(self):
        before = self.stored()
        for text in ("two\nlines", "   "):
            self.change("POST", "", 400, text=text)
            self.change("PUT", f"/{self.key(self.first)}", 400, text=text)
        self.assertEqual(before, self.stored())

    def test_another_owner_of_the_same_text_is_not_touched(self):
        self.call("PUT", f"{self.base()}/{self.key(self.first)}/pin")
        self.assertFalse(any(line["pinned"] for line in self.lines(other=True)["lines"]))
        only_here = self.key(self.second)
        self.assertNotIn(self.second, [line["text"] for line in self.lines(other=True)["lines"]])
        self.call("PUT", f"{self.base(other=True)}/{only_here}/pin", 404)
        version = self.lines(other=True)["version"]
        self.call("DELETE", f"{self.base(other=True)}/{only_here}?expected_version={version}", 404)


class BotLineTests(LineCases, Case):
    first, second = "Uses pnpm.", "Port 8137."

    def setUp(self):
        super().setUp()
        self.scope = ("bot", self.bot)
        self.original = self.stored()

    def base(self, other=False):
        return f"/api/bots/{self.other_bot if other else self.bot}/memory-lines"

    def stored(self):
        return bots.get_bot_doc(self.bot, "memory")["content"]

    def test_origin_is_reported_only_when_recorded(self):
        self.assertEqual(["owner", "owner"], [line["origin"] for line in self.lines()["lines"]])
        bots.set_bot_doc(self.bot, "memory", self.stored() + "\n- Learned one.", source="bot_chat")
        self.assertEqual("bot_chat", self.lines()["lines"][-1]["origin"])
        db.execute("DELETE FROM bot_doc_revisions WHERE bot_id = ?", (self.bot,))
        self.assertEqual([None] * 3, [line["origin"] for line in self.lines()["lines"]])

    def test_revisions_restore_and_the_document_editor_keep_working(self):
        version = self.lines()["version"]
        self.change("PUT", f"/{self.key(self.first)}", text="Uses npm.")
        self.assertEqual("- Uses npm.\n- Port 8137.", self.stored())
        doc = self.lines()["version"]
        self.call("POST", f"/api/bots/{self.bot}/docs/memory/restore", json={"version": version, "expected_version": doc})
        self.assertEqual(self.original, self.stored())
        self.call("PUT", f"/api/bots/{self.bot}/docs/memory", json={"content": "- Whole.", "expected_version": doc + 1})
        self.assertEqual(["Whole."], [line["text"] for line in self.lines()["lines"]])

    def test_unknown_bot(self):
        self.get("/api/bots/missing/memory-lines", 404)


class TeamNoteTests(LineCases, Case):
    first, second = "Releases on Friday.", "Shots in docs."

    def setUp(self):
        super().setUp()
        self.scope = ("team", self.team)
        self.original = self.stored()

    def base(self, other=False):
        return f"/api/bot-teams/{self.other_team if other else self.team}/note-lines"

    def stored(self):
        return bot_teams.get_team_notes(self.team)["content"]

    def test_the_document_editor_keeps_working(self):
        self.call("PUT", f"/api/bot-teams/{self.team}/docs/notes", json={"content": "Whole."})
        self.assertEqual([("Whole.", None)], [(x["text"], x["origin"]) for x in self.lines()["lines"]])

    def test_unknown_team(self):
        self.get("/api/bot-teams/missing/note-lines", 404)


class DesktopOnlyTests(Case):
    def routes(self, memory_id):
        body = {"text": "x", "expected_version": 1}
        for base in (f"/api/bots/{self.bot}/memory-lines", f"/api/bot-teams/{self.team}/note-lines"):
            key = self.get(base)["lines"][0]["key"]
            yield "GET", base, None
            yield "POST", base, body
            yield "PUT", f"{base}/{key}", body
            yield "DELETE", f"{base}/{key}?expected_version=1", None
            yield "PUT", f"{base}/{key}/pin", None
            yield "DELETE", f"{base}/{key}/pin", None
        yield "PUT", f"/api/memories/{memory_id}/pin", None
        yield "DELETE", f"/api/memories/{memory_id}/pin", None
        yield "PUT", f"/api/memories/{memory_id}/until", {"expires_at": FUTURE}

    def snapshot(self):
        return [
            db.rows("SELECT * FROM memory_pins"),
            db.rows("SELECT id, content, expires_at FROM agent_memories"),
            db.rows("SELECT * FROM bot_docs"),
            db.rows("SELECT * FROM bot_team_docs"),
        ]

    def test_a_remote_device_cannot_reach_the_new_routes(self):
        memory_id = self.memory("Call me Alex.")
        routes, before = list(self.routes(memory_id)), self.snapshot()
        client = channel_client("web-remote")
        for method, url, body in routes:
            response = client.request(method, url, json=body)
            self.assertEqual((403, "desktop_only"), (response.status_code, response.json().get("detail", {}).get("code")), f"{method} {url}")
            self.assertFalse(remote_access.is_allowed(method, url.split("?")[0]), f"{method} {url}")
        self.assertEqual(before, self.snapshot())

    def test_only_the_guarded_routes_call_the_owner_writes(self):
        """Telegram, WhatsApp, email, jadwal, webhook, dan tool agen tidak lewat HTTP: tidak boleh ada pemanggil lain."""
        root = Path(__file__).parent
        calls = re.compile(r"\b(?:set_pinned|set_expiry|owner_change|owner_pin)\b")
        callers = {
            path.relative_to(root).as_posix()
            for path in root.rglob("*.py")
            if ".venv" not in path.parts and not path.name.startswith("test_") and calls.search(path.read_text(encoding="utf-8"))
        }
        self.assertEqual({"agent_memory.py", "bot_lines.py", "routers/bot_teams.py", "routers/bots.py", "routers/search_memory.py"}, callers)

if __name__ == "__main__":
    unittest.main()
