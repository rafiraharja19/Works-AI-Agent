"""35.6b: editor Soul/Memory per Bot: konflik versi, riwayat, Restore, batas, dan isolasi."""

from __future__ import annotations

import threading
import unittest

from store import bots
from test_bots_teams_api import BotsTeamsApiTests


class BotDocsEditorTests(BotsTeamsApiTests):
    def setUp(self) -> None:
        super().setUp()
        team = self._create_video_team()
        self.boss = team["boss"]["id"]
        other = self.client.post("/api/bot-teams", json={"name": "Other", "slug": "other"}).json()
        self.other_boss = other["boss"]["id"]

    def _doc(self, bot_id: str, kind: str = "memory") -> dict:
        return self.client.get(f"/api/bots/{bot_id}/docs/{kind}").json()["doc"]

    def _put(self, content: str, version: int, bot_id: str | None = None, kind: str = "memory", **extra):
        body = {"content": content, "expected_version": version, **extra}
        return self.client.put(f"/api/bots/{bot_id or self.boss}/docs/{kind}", json=body)

    def _history(self, bot_id: str | None = None) -> dict:
        return self.client.get(f"/api/bots/{bot_id or self.boss}/history").json()

    def test_add_forget_restore_and_sources(self) -> None:
        start = self._doc(self.boss)["version"]
        self.assertEqual(self._put("one\ntwo", start).status_code, 200)
        self.assertEqual(self._put("two", start + 1, summary="Forgot 1 memory").status_code, 200)
        bots.set_bot_doc(self.boss, "memory", "two\nfrom chat", source="bot_chat")
        history = self._history()
        self.assertEqual([(e["text"], e["source"]) for e in history["entries"]], [("two", "owner"), ("from chat", "bot_chat")])

        restored = self.client.post(f"/api/bots/{self.boss}/docs/memory/restore", json={"version": start + 1, "expected_version": start + 3})
        self.assertEqual(restored.status_code, 200)
        self.assertEqual(restored.json()["doc"]["content"], "one\ntwo")
        newest = [r for r in self._history()["revisions"] if r["doc_kind"] == "memory"]
        self.assertEqual((newest[0]["version"], newest[0]["source"]), (start + 4, "undo"))
        self.assertEqual(len(newest), start + 4)
        self.assertNotIn("content", newest[0])

        missing = self.client.post(f"/api/bots/{self.boss}/docs/memory/restore", json={"version": 999, "expected_version": start + 4})
        self.assertEqual(missing.status_code, 404)

    def test_stale_writer_is_rejected(self) -> None:
        base = self._doc(self.boss, "soul")["version"]
        codes: list[int] = []
        threads = [threading.Thread(target=lambda t=t: codes.append(self._put(t, base, kind="soul").status_code)) for t in ("first", "second")]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sorted(codes), [200, 409])
        self.assertEqual(self._doc(self.boss, "soul")["version"], base + 1)
        stale = self.client.post(f"/api/bots/{self.boss}/docs/soul/restore", json={"version": 1, "expected_version": base})
        self.assertEqual(stale.status_code, 409)

    def test_keep_theirs_records_losing_draft(self) -> None:
        bots.set_bot_doc(self.boss, "memory", "theirs", source="bot_chat")
        current = self._doc(self.boss)
        response = self._put("mine", current["version"], keep_current=True)
        self.assertEqual(response.json()["doc"]["content"], "theirs")
        rows = bots.list_bot_doc_revisions(self.boss, "memory")
        self.assertEqual([(r["content"], r["source"]) for r in rows[:2]], [("theirs", "bot_chat"), ("mine", "owner")])

    def test_limits(self) -> None:
        version = self._doc(self.boss)["version"]
        self.assertEqual(self._put("x\n" * (bots.MEMORY_MAX_ENTRIES + 1), version).status_code, 400)
        self.assertEqual(self._put("y" * (bots.MEMORY_ENTRY_MAX_CHARS + 1), version).status_code, 400)
        self.assertEqual(self._put("z" * (bots.BOT_DOC_MAX_CHARS + 1), version, kind="soul").status_code, 422)
        self.assertEqual(self._put("no version", None).status_code, 422)

    def test_one_bot_never_reaches_another(self) -> None:
        self._put("private", self._doc(self.boss)["version"])
        self.assertEqual(self._history(self.other_boss)["entries"], [])
        self.assertEqual(self._doc(self.other_boss)["content"], "")
        # Nomor versi hanya milik bot+dokumen itu sendiri.
        response = self.client.post(f"/api/bots/{self.other_boss}/docs/memory/restore", json={"version": 2, "expected_version": 1})
        self.assertEqual(response.status_code, 404)


for _name in [n for n in dir(BotsTeamsApiTests) if n.startswith("test_")]:
    setattr(BotDocsEditorTests, _name, None)
del BotsTeamsApiTests

if __name__ == "__main__":
    unittest.main()
