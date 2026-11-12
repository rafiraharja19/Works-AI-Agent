"""REST percakapan dan pesan untuk UI (Fase 8-API-1). SQLite :memory: sungguhan, tanpa jaringan."""

import time
import unittest

from fastapi.testclient import TestClient

import main
from store import chat_data, db


class ApiCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)

    def conversation(self, title=None, with_message=False, **extra):
        row = db.insert("conversations", {"title": title, **extra})
        if with_message:  # daftar menyembunyikan percakapan tanpa pesan (14b.B1e)
            db.insert("messages", {"conversation_id": row["id"], "role": "user", "content": "isi", "parent_id": None})
        return row["id"]

    def message(self, cid, role="user", content="isi", parent=None, created_at=None):
        values = {"conversation_id": cid, "role": role, "content": content, "parent_id": parent}
        if created_at:
            values["created_at"] = created_at
        return db.insert("messages", values)["id"]


class ListAndCreateTests(ApiCase):
    def test_create_returns_new_conversation(self):
        response = self.client.post("/api/conversations")
        self.assertEqual(response.status_code, 201)
        row = response.json()["conversation"]
        self.assertEqual((row["archived"], row["pinned"], row["unread"]), (False, False, False))
        self.assertEqual(db.scalar("SELECT count(*) FROM conversations"), 1)

    def test_list_excludes_archived_orders_newest_first_and_pages(self):
        for i in range(5):  # updated_at hanya bisa diatur saat INSERT (trigger mengembalikannya saat UPDATE)
            self.conversation(f"c{i}", with_message=True, updated_at=f"2026-01-0{i + 1}T00:00:00.000000+00:00", archived=1 if i == 0 else 0)
        page = self.client.get("/api/conversations?limit=2").json()
        self.assertEqual([c["title"] for c in page["conversations"]], ["c4", "c3"])
        self.assertTrue(page["has_more"])
        rest = self.client.get("/api/conversations?limit=2&offset=2").json()
        self.assertEqual([c["title"] for c in rest["conversations"]], ["c2", "c1"])
        self.assertFalse(rest["has_more"])
        archived = self.client.get("/api/conversations?archived=true").json()
        self.assertEqual([c["title"] for c in archived["conversations"]], ["c0"])

    def test_title_filter_is_case_insensitive_and_escapes_wildcards(self):
        self.conversation("Rapat Mingguan", with_message=True)
        self.conversation("diskon 50% hari ini", with_message=True)
        self.conversation("tanpa persen", with_message=True)
        self.assertEqual(len(self.client.get("/api/conversations?q=rapat").json()["conversations"]), 1)
        self.assertEqual(len(self.client.get("/api/conversations?q=50%25").json()["conversations"]), 1)  # '%' literal
        self.assertEqual(len(self.client.get("/api/conversations?q=_").json()["conversations"]), 0)  # '_' literal

    def test_latest_picks_unarchived_with_newest_message(self):
        old = self.conversation("lama", last_message_at="2026-01-01T00:00:00.000000+00:00")
        new = self.conversation("baru", last_message_at="2026-02-01T00:00:00.000000+00:00")
        gone = self.conversation("arsip", last_message_at="2026-03-01T00:00:00.000000+00:00", archived=1)
        self.assertEqual(self.client.get("/api/conversations/latest").json()["conversation"]["id"], new)
        db.execute("DELETE FROM conversations WHERE id IN (?, ?, ?)", (old, new, gone))
        self.assertIsNone(self.client.get("/api/conversations/latest").json()["conversation"])

    def test_titles_search_covers_archived_too(self):
        self.conversation("Anggaran 2026", archived=1)
        self.conversation("Anggaran rumah")
        found = self.client.get("/api/conversations/titles?q=anggaran").json()["results"]
        self.assertEqual(len(found), 2)
        self.assertEqual(self.client.get("/api/conversations/titles?q=").status_code, 422)

    def test_get_one_and_unknown_is_404(self):
        cid = self.conversation("satu")
        self.assertEqual(self.client.get(f"/api/conversations/{cid}").json()["conversation"]["title"], "satu")
        self.assertEqual(self.client.get("/api/conversations/tidak-ada").status_code, 404)


class UpdateTests(ApiCase):
    def test_patch_title_pin_unread(self):
        cid = self.conversation("lama")
        response = self.client.patch(f"/api/conversations/{cid}", json={"title": "  baru  ", "pinned": True, "unread": True})
        row = response.json()["conversation"]
        self.assertEqual((row["title"], row["pinned"], row["unread"]), ("baru", True, True))

    def test_patch_title_null_clears_and_long_title_is_trimmed(self):
        cid = self.conversation("ada")
        self.assertIsNone(self.client.patch(f"/api/conversations/{cid}", json={"title": None}).json()["conversation"].get("title"))
        long_title = "x" * 900
        stored = self.client.patch(f"/api/conversations/{cid}", json={"title": long_title}).json()["conversation"]["title"]
        self.assertEqual(len(stored), chat_data.MAX_TITLE_CHARS)

    def test_patch_rejects_unknown_fields_and_unknown_conversation(self):
        cid = self.conversation("a")
        self.assertEqual(self.client.patch(f"/api/conversations/{cid}", json={"archived": True}).status_code, 422)
        self.assertEqual(self.client.patch(f"/api/conversations/{cid}", json={"ai_status": "generating"}).status_code, 422)
        self.assertEqual(self.client.patch("/api/conversations/tidak-ada", json={"title": "x"}).status_code, 404)

    def test_pin_and_unread_do_not_change_ordering_columns_unexpectedly(self):
        cid = self.conversation("a")
        before = chat_data.get_conversation(cid)["updated_at"]
        self.client.patch(f"/api/conversations/{cid}", json={"unread": True})
        self.assertEqual(chat_data.get_conversation(cid)["updated_at"], before)  # trigger: unread tidak menggeser updated_at


class ArchiveTests(ApiCase):
    def test_archive_and_restore(self):
        cid = self.conversation("a")
        self.assertTrue(self.client.post(f"/api/conversations/{cid}/archive", json={"archived": True}).json()["conversation"]["archived"])
        self.assertFalse(self.client.post(f"/api/conversations/{cid}/archive", json={"archived": False}).json()["conversation"]["archived"])

    def test_compare_and_set_conflicts_when_row_changed(self):
        cid = self.conversation("a")
        snapshot = chat_data.get_conversation(cid)
        time.sleep(0.01)  # updated_at berpresisi milidetik
        db.execute("UPDATE conversations SET title = 'diubah' WHERE id = ?", (cid,))  # menggeser updated_at
        response = self.client.post(
            f"/api/conversations/{cid}/archive",
            json={"archived": True, "expected_updated_at": snapshot["updated_at"], "expected_archived": False},
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"]["code"], "archive_conflict")
        self.assertFalse(chat_data.get_conversation(cid)["archived"])

    def test_compare_and_set_succeeds_with_fresh_snapshot(self):
        cid = self.conversation("a")
        snapshot = chat_data.get_conversation(cid)
        response = self.client.post(
            f"/api/conversations/{cid}/archive",
            json={"archived": True, "expected_updated_at": snapshot["updated_at"], "expected_archived": False},
        )
        self.assertEqual(response.status_code, 200)

    def test_archive_unknown_is_404(self):
        self.assertEqual(self.client.post("/api/conversations/tidak-ada/archive", json={"archived": True}).status_code, 404)

    def test_archive_all_and_restore_all_keep_pins(self):
        pinned = self.conversation("p", pinned=1)
        self.conversation("q")
        self.assertEqual(self.client.post("/api/conversations/archive-all", json={"archived": True}).json(), {"updated": 2})
        self.assertEqual(self.client.post("/api/conversations/archive-all", json={"archived": True}).json(), {"updated": 0})
        self.assertTrue(chat_data.get_conversation(pinned)["pinned"])
        self.assertEqual(self.client.post("/api/conversations/archive-all", json={"archived": False}).json(), {"updated": 2})


class DeleteTests(ApiCase):
    def test_delete_removes_conversation_with_messages_and_branches(self):
        cid = self.conversation("a")
        root = self.message(cid)
        child = self.message(cid, "assistant", parent=root)
        self.message(cid, "user", parent=child)
        self.assertEqual(self.client.delete(f"/api/conversations/{cid}").json(), {"deleted": True})
        self.assertEqual(db.scalar("SELECT count(*) FROM messages"), 0)
        self.assertEqual(self.client.delete(f"/api/conversations/{cid}").status_code, 404)

    def test_delete_all_requires_explicit_confirmation(self):
        self.conversation("a")
        self.conversation("b")
        response = self.client.delete("/api/conversations")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"]["code"], "confirm_required")
        self.assertEqual(db.scalar("SELECT count(*) FROM conversations"), 2)
        self.assertEqual(self.client.delete("/api/conversations?confirm=all").json(), {"deleted": 2})
        self.assertEqual(db.scalar("SELECT count(*) FROM conversations"), 0)


class MessageTests(ApiCase):
    def test_list_messages_oldest_first_with_decoded_json(self):
        cid = self.conversation("a")
        first = self.message(cid, "user", "tanya", created_at="2026-01-01T00:00:00.000001+00:00")
        db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "jawab", "parent_id": first, "artifacts": [{"type": "note"}], "created_at": "2026-01-01T00:00:01.000000+00:00"})
        messages = self.client.get(f"/api/conversations/{cid}/messages").json()["messages"]
        self.assertEqual([m["content"] for m in messages], ["tanya", "jawab"])
        self.assertEqual(messages[1]["artifacts"], [{"type": "note"}])
        self.assertEqual(self.client.get("/api/conversations/tidak-ada/messages").status_code, 404)

    def test_messages_are_not_mixed_between_conversations(self):
        a, b = self.conversation("a"), self.conversation("b")
        self.message(a, content="milik a")
        self.message(b, content="milik b")
        self.assertEqual([m["content"] for m in self.client.get(f"/api/conversations/{a}/messages").json()["messages"]], ["milik a"])

    def test_active_path_follows_active_leaf(self):
        cid = self.conversation("a")
        root = self.message(cid, "user", "u1")
        branch_a = self.message(cid, "assistant", "a1", parent=root)
        self.message(cid, "assistant", "a2", parent=root)  # cabang lain
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (branch_a, cid))
        body = self.client.get(f"/api/conversations/{cid}/active-path").json()
        self.assertEqual(body["active_leaf_id"], branch_a)
        self.assertEqual([m["content"] for m in body["messages"]], ["u1", "a1"])
        self.assertEqual(body["messages"][1]["sibling_count"], 2)

    def test_active_path_is_empty_without_leaf(self):
        cid = self.conversation("a")
        self.message(cid)
        body = self.client.get(f"/api/conversations/{cid}/active-path").json()
        self.assertEqual((body["active_leaf_id"], body["messages"]), (None, []))

    def test_delete_messages_from_timestamp_is_inclusive_and_scoped(self):
        cid, other = self.conversation("a"), self.conversation("b")
        keep = self.message(cid, "user", "satu", created_at="2026-01-01T00:00:01.000000+00:00")
        mid = self.message(cid, "assistant", "dua", parent=keep, created_at="2026-01-01T00:00:02.000000+00:00")
        self.message(cid, "user", "tiga", parent=mid, created_at="2026-01-01T00:00:03.000000+00:00")
        self.message(other, "user", "lain", created_at="2026-01-01T00:00:03.000000+00:00")
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (mid, cid))
        response = self.client.delete(f"/api/conversations/{cid}/messages", params={"from_created_at": "2026-01-01T00:00:02.000000+00:00"})
        self.assertEqual(response.json(), {"deleted": 2})
        self.assertEqual([m["content"] for m in chat_data.list_messages(cid)], ["satu"])
        self.assertEqual(len(chat_data.list_messages(other)), 1)
        self.assertEqual(chat_data.get_conversation(cid)["active_leaf_id"], keep)  # daun yang terhapus pindah ke pesan terbaru yang tersisa (21.7-9)

    def test_delete_messages_requires_timestamp_and_known_conversation(self):
        cid = self.conversation("a")
        self.assertEqual(self.client.delete(f"/api/conversations/{cid}/messages").status_code, 422)
        self.assertEqual(self.client.delete("/api/conversations/tidak-ada/messages", params={"from_created_at": "2026-01-01"}).status_code, 404)


if __name__ == "__main__":
    unittest.main()
