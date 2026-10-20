"""Uji lapisan data SQLite (``store/``) pada database ``:memory:`` sungguhan: migrasi, trigger, dan 14 pengganti RPC."""

import sqlite3
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from store import db, migrate, rpc


def make_conversation(**fields) -> str:
    return db.insert("conversations", fields)["id"]


def make_message(conversation_id, parent_id=None, role="user", content="x", **fields) -> dict:
    return db.insert("messages", {
        "conversation_id": conversation_id, "parent_id": parent_id, "role": role, "content": content,
        "created_at": db.now_iso(), **fields,
    })


class StoreTestCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)


class MigrationRunnerTests(unittest.TestCase):
    def test_baseline_creates_schema_and_sets_version(self):
        conn = sqlite3.connect(":memory:")
        latest = migrate.latest_version()
        self.assertEqual(migrate.migrate(conn), latest)
        self.assertEqual(migrate.current_version(conn), latest)
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
        self.assertTrue({"conversations", "messages", "pending_tool_calls", "research_jobs", "schema_migrations"} <= tables)
        self.assertEqual(migrate.migrate(conn), latest)  # idempoten

    def test_numbered_migrations_apply_once_in_order(self):
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            (directory / "0002_add_note.sql").write_text("ALTER TABLE conversations ADD COLUMN note TEXT;", encoding="utf-8")
            (directory / "0003_index_note.sql").write_text("CREATE INDEX conv_note_idx ON conversations (note);", encoding="utf-8")
            conn = sqlite3.connect(":memory:")
            self.assertEqual(migrate.migrate(conn, directory), 3)
            self.assertEqual(migrate.migrate(conn, directory), 3)
            applied = [r[0] for r in conn.execute("SELECT version FROM schema_migrations ORDER BY version")]
            self.assertEqual(applied, [1, 2, 3])

    def test_failed_migration_rolls_back_and_keeps_version(self):
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            (directory / "0002_broken.sql").write_text(
                "ALTER TABLE conversations ADD COLUMN ok_col TEXT; INSERT INTO tidak_ada VALUES (1);", encoding="utf-8")
            conn = sqlite3.connect(":memory:")
            conn.isolation_level = None
            with self.assertRaises(sqlite3.Error):
                migrate.migrate(conn, directory)
            self.assertEqual(migrate.current_version(conn), 1)
            columns = [r[1] for r in conn.execute("PRAGMA table_info(conversations)")]
            self.assertNotIn("ok_col", columns)

    def test_db_newer_than_code_is_rejected(self):
        conn = sqlite3.connect(":memory:")
        migrate.migrate(conn)
        conn.execute("PRAGMA user_version = 99")
        with self.assertRaises(RuntimeError):
            migrate.migrate(conn)

    def test_duplicate_or_low_migration_numbers_are_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            (directory / "0001_again.sql").write_text("SELECT 1;", encoding="utf-8")
            with self.assertRaises(RuntimeError):
                migrate.migration_files(directory)


class ConnectionTests(unittest.TestCase):
    def tearDown(self):
        db.close()

    def test_file_database_uses_wal_and_env_location(self):
        with tempfile.TemporaryDirectory() as folder:
            target = str(Path(folder) / "sub" / "works.db")
            with mock.patch.dict("os.environ", {"WORKS_DB_PATH": target}):
                db.close()
                self.assertEqual(db.scalar("PRAGMA journal_mode"), "wal")
                self.assertEqual(db.scalar("PRAGMA foreign_keys"), 1)
            db.close()
            self.assertTrue(Path(target).exists())

    def test_default_location_is_under_appdata(self):
        with mock.patch.dict("os.environ", {"APPDATA": "C:/Users/x/AppData/Roaming", "WORKS_DB_PATH": "", "WORKS_DATA_DIR": ""}):
            self.assertEqual(Path(db.db_path()), Path("C:/Users/x/AppData/Roaming/Works/works.db"))
            self.assertEqual(db.files_dir(), Path("C:/Users/x/AppData/Roaming/Works/files"))

    def test_transaction_rolls_back_and_nested_joins_outer(self):
        db.reset(":memory:")
        with self.assertRaises(RuntimeError):
            with db.transaction():
                make_conversation(title="a")
                with db.transaction():
                    make_conversation(title="b")
                raise RuntimeError("batal")
        self.assertEqual(db.scalar("SELECT count(*) FROM conversations"), 0)

    def test_connection_is_shared_across_threads(self):
        db.reset(":memory:")
        cid = make_conversation(title="t")
        seen = []
        worker = threading.Thread(target=lambda: seen.append(db.row("SELECT title FROM conversations WHERE id = ?", (cid,))))
        worker.start()
        worker.join()
        self.assertEqual(seen[0]["title"], "t")


class SchemaBehaviourTests(StoreTestCase):
    def test_json_and_bool_columns_roundtrip(self):
        cid = make_conversation(archived=True)
        message = make_message(cid, artifacts=[{"type": "table"}], stages=[{"name": "x"}])
        self.assertEqual(message["artifacts"], [{"type": "table"}])
        self.assertTrue(db.row("SELECT archived FROM conversations WHERE id = ?", (cid,))["archived"])

    def test_artifacts_must_be_array(self):
        cid = make_conversation()
        with self.assertRaises(sqlite3.IntegrityError):
            make_message(cid, artifacts={"type": "table"})

    def test_parent_must_belong_to_same_conversation(self):
        first, second = make_conversation(), make_conversation()
        parent = make_message(first)
        with self.assertRaises(sqlite3.IntegrityError):
            make_message(second, parent_id=parent["id"])

    def test_status_only_update_keeps_updated_at_but_title_bumps_it(self):
        cid = make_conversation(updated_at="2020-01-01T00:00:00.000000+00:00")
        db.execute("UPDATE conversations SET ai_status = 'generating', unread = 1 WHERE id = ?", (cid,))
        row = db.row("SELECT updated_at, ai_status_at FROM conversations WHERE id = ?", (cid,))
        self.assertEqual(row["updated_at"], "2020-01-01T00:00:00.000000+00:00")
        self.assertGreater(row["ai_status_at"], "2020-01-01")
        db.execute("UPDATE conversations SET title = 'baru' WHERE id = ?", (cid,))
        self.assertGreater(db.row("SELECT updated_at FROM conversations WHERE id = ?", (cid,))["updated_at"], "2021")

    def test_deleting_conversation_cascades_and_marks_files_deleted(self):
        cid = make_conversation()
        make_message(cid)
        file_id = db.insert("chat_files", {"conversation_id": cid, "name": "a.txt", "size": 1, "expires_at": db.now_iso()})["id"]
        db.execute("DELETE FROM conversations WHERE id = ?", (cid,))
        self.assertEqual(db.scalar("SELECT count(*) FROM messages"), 0)
        row = db.row("SELECT status, conversation_id FROM chat_files WHERE id = ?", (file_id,))
        self.assertEqual((row["status"], row["conversation_id"]), ("deleted", None))

    def test_deleting_a_very_long_chain_does_not_hit_trigger_depth(self):
        """Cascade rekursif SQLite berhenti di 1000 tingkat; parent FK sengaja NO ACTION."""
        cid = make_conversation()
        parent = None
        with db.transaction():
            for _ in range(1500):
                parent = make_message(cid, parent_id=parent)["id"]
        db.execute("DELETE FROM conversations WHERE id = ?", (cid,))
        self.assertEqual(db.scalar("SELECT count(*) FROM messages"), 0)

    def test_deleting_leaf_message_clears_active_leaf(self):
        cid = make_conversation()
        leaf = make_message(cid)
        self.assertTrue(rpc.advance_active_leaf(cid, None, leaf["id"]))
        db.execute("DELETE FROM messages WHERE id = ?", (leaf["id"],))
        self.assertIsNone(db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (cid,))["active_leaf_id"])


class TreeRpcTests(StoreTestCase):
    def build_tree(self):
        """root -> a1 -> a2 ; root -> b1 (cabang kedua, lebih baru)."""
        cid = make_conversation()
        root = make_message(cid, content="root")
        a1 = make_message(cid, root["id"], "assistant", "a1")
        a2 = make_message(cid, a1["id"], "user", "a2")
        b1 = make_message(cid, root["id"], "assistant", "b1")
        return cid, root, a1, a2, b1

    def test_active_path_is_root_to_leaf_with_sibling_counts(self):
        cid, root, a1, a2, b1 = self.build_tree()
        self.assertTrue(rpc.advance_active_leaf(cid, None, a2["id"]))
        path = rpc.conversation_active_path(cid)
        self.assertEqual([m["content"] for m in path], ["root", "a1", "a2"])
        self.assertEqual([(m["sibling_index"], m["sibling_count"]) for m in path], [(1, 1), (1, 2), (1, 1)])
        self.assertTrue(rpc.advance_active_leaf(cid, a2["id"], b1["id"]))
        path = rpc.conversation_active_path(cid)
        self.assertEqual([m["content"] for m in path], ["root", "b1"])
        self.assertEqual((path[1]["sibling_index"], path[1]["sibling_count"]), (2, 2))
        self.assertEqual(path[1]["parent_id"], root["id"])

    def test_active_path_is_empty_without_leaf(self):
        cid, *_ = self.build_tree()
        self.assertEqual(rpc.conversation_active_path(cid), [])

    def test_advance_active_leaf_is_compare_and_swap(self):
        cid, root, a1, a2, b1 = self.build_tree()
        self.assertTrue(rpc.advance_active_leaf(cid, None, a1["id"]))
        self.assertFalse(rpc.advance_active_leaf(cid, None, a2["id"]))  # pengamat lama kalah
        self.assertFalse(rpc.advance_active_leaf(cid, "bukan-daun", a2["id"]))
        self.assertTrue(rpc.advance_active_leaf(cid, a1["id"], b1["id"]))  # saudara boleh, bukan hanya anak
        other = make_conversation()
        self.assertFalse(rpc.advance_active_leaf(other, None, a1["id"]))  # pesan milik percakapan lain ditolak

    def test_set_active_branch_picks_newest_leaf_under_message(self):
        cid, root, a1, a2, b1 = self.build_tree()
        self.assertEqual(rpc.set_active_branch(cid, a1["id"]), a2["id"])
        self.assertEqual(rpc.set_active_branch(cid, root["id"]), b1["id"])
        self.assertEqual(db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (cid,))["active_leaf_id"], b1["id"])
        self.assertEqual(rpc.set_active_branch(cid, a2["id"]), a2["id"])  # daun memilih dirinya

    def test_set_active_branch_rejects_unknown_targets(self):
        cid, root, *_ = self.build_tree()
        self.assertIsNone(rpc.set_active_branch(cid, "tidak-ada"))
        self.assertIsNone(rpc.set_active_branch("tidak-ada", root["id"]))
        self.assertIsNone(rpc.set_active_branch(make_conversation(), root["id"]))


class StaleStatusTests(StoreTestCase):
    def test_only_stale_generating_rows_are_reset(self):
        fresh, stale, waiting = make_conversation(), make_conversation(), make_conversation()
        old = db.now_iso(-3600)
        for cid, status in ((fresh, "generating"), (stale, "generating"), (waiting, "awaiting_input")):
            db.execute("UPDATE conversations SET ai_status = ? WHERE id = ?", (status, cid))
        db.execute("UPDATE conversations SET ai_status_at = ? WHERE id IN (?, ?)", (old, stale, waiting))
        self.assertEqual(rpc.reset_stale_ai_status(15), 1)
        status = {c: db.row("SELECT ai_status FROM conversations WHERE id = ?", (c,))["ai_status"] for c in (fresh, stale, waiting)}
        self.assertEqual(status, {fresh: "generating", stale: "idle", waiting: "awaiting_input"})


class PendingToolCallRpcTests(StoreTestCase):
    def setUp(self):
        super().setUp()
        self.cid = make_conversation()
        self.user = make_message(self.cid, content="tanya")
        rpc.advance_active_leaf(self.cid, None, self.user["id"])
        self.state = {"tree_parent_id": self.user["id"], "tree_expected_leaf_id": self.user["id"], "contents": []}

    def create(self, **extra):
        return rpc.pending_tool_call_replace(
            self.cid, "ask_user_question", self.state, [{"question": "q"}], expected_leaf=self.user["id"], **extra)

    def claim(self, pending_id, **extra):
        return rpc.pending_tool_call_claim(self.cid, pending_id, self.user["id"], self.user["id"], **extra)

    def test_replace_creates_then_rejects_second_generation(self):
        created = self.create()
        self.assertEqual(created["outcome"], "replaced")
        self.assertEqual(self.create()["outcome"], "generation_exists")
        row = db.row("SELECT * FROM pending_tool_calls WHERE id = ?", (created["id"],))
        self.assertEqual((row["status"], row["questions"]), ("pending", [{"question": "q"}]))
        conversation = db.row("SELECT ai_status, unread FROM conversations WHERE id = ?", (self.cid,))
        self.assertEqual((conversation["ai_status"], conversation["unread"]), ("awaiting_input", False))

    def test_replace_fails_when_branch_changed(self):
        result = rpc.pending_tool_call_replace(self.cid, "ask_user_question", self.state, None, expected_leaf="lain")
        self.assertEqual(result["outcome"], "branch_changed")

    def test_double_claim_is_rejected_while_lease_active(self):
        pending_id = self.create()["id"]
        first = self.claim(pending_id)
        self.assertEqual(first["outcome"], "claimed")
        self.assertTrue(first["attempt_id"])
        second = self.claim(pending_id)
        self.assertEqual(second["outcome"], "running")
        self.assertEqual(second["attempt_id"], first["attempt_id"])

    def test_expired_lease_can_be_reclaimed_with_new_attempt(self):
        pending_id = self.create()["id"]
        first = self.claim(pending_id)
        db.execute("UPDATE pending_tool_calls SET lease_expires_at = ? WHERE id = ?", (db.now_iso(-5), pending_id))
        second = self.claim(pending_id)
        self.assertEqual(second["outcome"], "claimed")
        self.assertNotEqual(second["attempt_id"], first["attempt_id"])

    def test_claim_checks_branch_and_unknown_ids(self):
        pending_id = self.create()["id"]
        self.assertEqual(rpc.pending_tool_call_claim(self.cid, pending_id, "x", self.user["id"])["outcome"], "branch_changed")
        self.assertEqual(rpc.pending_tool_call_claim(self.cid, pending_id, None, "lain")["outcome"], "branch_changed")
        self.assertEqual(rpc.pending_tool_call_claim(self.cid, "tidak-ada")["outcome"], "not_found")
        self.assertEqual(rpc.pending_tool_call_claim("tidak-ada", pending_id)["outcome"], "not_found")

    def test_release_is_fenced_by_attempt_id(self):
        pending_id = self.create()["id"]
        claimed = self.claim(pending_id)
        self.assertFalse(rpc.pending_tool_call_release(self.cid, pending_id, "attempt-lain"))
        self.assertTrue(rpc.pending_tool_call_release(self.cid, pending_id, claimed["attempt_id"]))
        self.assertEqual(db.row("SELECT status FROM pending_tool_calls WHERE id = ?", (pending_id,))["status"], "pending")
        self.assertFalse(rpc.pending_tool_call_release(self.cid, pending_id, claimed["attempt_id"]))
        self.assertEqual(self.claim(pending_id)["outcome"], "claimed")

    def test_repause_rotates_generation_and_stale_attempt_cannot_replace(self):
        old_id = self.create()["id"]
        claimed = self.claim(old_id)
        stale = self.create(expected_pending_id=old_id, attempt_id="attempt-lain")
        self.assertEqual(stale["outcome"], "stale")
        replaced = self.create(expected_pending_id=old_id, attempt_id=claimed["attempt_id"])
        self.assertEqual(replaced["outcome"], "replaced")
        self.assertNotEqual(replaced["id"], old_id)
        self.assertEqual(self.claim(old_id)["outcome"], "not_found")  # kartu lama mati
        self.assertEqual(db.scalar("SELECT status FROM pending_tool_calls WHERE id = ?", (replaced["id"],)), "pending")

    def finalize(self, pending_id, attempt_id, **extra):
        args = dict(
            conversation_id=self.cid, pending_id=pending_id, attempt_id=attempt_id, expected_leaf=self.user["id"],
            message={"content": "jawaban", "model": "m", "stages": None, "parent_id": self.user["id"], "artifacts": []},
            receipt={"ok": True}, unread=True)
        args.update(extra)
        return rpc.pending_tool_call_finalize(**args)

    def test_finalize_is_atomic_and_replays_receipt(self):
        pending_id = self.create()["id"]
        claimed = self.claim(pending_id)
        result = self.finalize(pending_id, claimed["attempt_id"])
        self.assertEqual(result["outcome"], "finalized")
        message = db.row("SELECT * FROM messages WHERE id = ?", (result["message_id"],))
        self.assertEqual((message["content"], message["role"], message["parent_id"]), ("jawaban", "assistant", self.user["id"]))
        self.assertIsNone(message["stages"])
        self.assertEqual(result["receipt"], {"ok": True, "message_id": message["id"]})
        self.assertEqual(db.scalar("SELECT count(*) FROM pending_tool_calls"), 0)
        conversation = db.row("SELECT * FROM conversations WHERE id = ?", (self.cid,))
        self.assertEqual((conversation["active_leaf_id"], conversation["ai_status"], conversation["unread"]), (message["id"], "idle", True))
        self.assertTrue(conversation["last_message_at"])
        replay = self.finalize(pending_id, claimed["attempt_id"])
        self.assertEqual(replay["outcome"], "finalized")
        self.assertIsNone(replay["message_id"])
        self.assertEqual(replay["receipt"]["message_id"], message["id"])
        self.assertEqual(db.scalar("SELECT count(*) FROM messages WHERE role = 'assistant'"), 1)
        self.assertEqual(self.claim(pending_id)["outcome"], "finalized")

    def test_finalize_rejects_wrong_attempt_expired_lease_and_moved_leaf(self):
        pending_id = self.create()["id"]
        claimed = self.claim(pending_id)
        self.assertEqual(self.finalize(pending_id, "attempt-lain")["outcome"], "stale")
        self.assertEqual(self.finalize(pending_id, claimed["attempt_id"], expected_leaf="lain")["outcome"], "stale")
        db.execute("UPDATE pending_tool_calls SET lease_expires_at = ? WHERE id = ?", (db.now_iso(-1), pending_id))
        self.assertEqual(self.finalize(pending_id, claimed["attempt_id"])["outcome"], "stale")
        self.assertEqual(db.scalar("SELECT count(*) FROM messages WHERE role = 'assistant'"), 0)
        self.assertEqual(db.scalar("SELECT count(*) FROM pending_tool_calls"), 1)

    def test_finalize_rolls_back_everything_when_leaf_cas_fails(self):
        pending_id = self.create()["id"]
        claimed = self.claim(pending_id)
        # Skenario nyata: daun digeser setelah validasi tetapi sebelum CAS -> seluruh transaksi dibatalkan.
        original = rpc.db.insert

        def insert_then_move(table, values, **kwargs):
            stored = original(table, values, **kwargs)
            db.execute("UPDATE conversations SET active_leaf_id = NULL WHERE id = ?", (self.cid,))
            return stored

        with mock.patch.object(rpc.db, "insert", insert_then_move):
            with self.assertRaises(rpc.PendingFinalizeLeafChanged):
                self.finalize(pending_id, claimed["attempt_id"])
        self.assertEqual(db.scalar("SELECT count(*) FROM messages WHERE role = 'assistant'"), 0)
        self.assertEqual(db.scalar("SELECT count(*) FROM pending_tool_call_receipts"), 0)
        self.assertEqual(db.scalar("SELECT count(*) FROM pending_tool_calls"), 1)


class ResearchJobRpcTests(StoreTestCase):
    def setUp(self):
        super().setUp()
        self.cid = make_conversation()
        self.request = make_message(self.cid, content="riset ini")

    def create(self, key="k1", **extra):
        args = dict(conversation_id=self.cid, request_message_id=self.request["id"], query="apa itu x",
                    options={"a": 1}, idempotency_key=key, max_active=2, budget={"b": 2})
        args.update(extra)
        return rpc.research_job_create(**args)

    def test_create_is_idempotent_and_decodes_json(self):
        first = self.create()
        again = self.create(query="beda tapi key sama")
        self.assertEqual(first["id"], again["id"])
        self.assertEqual((first["status"], first["options"], first["budget"], first["cancel_requested"]), ("queued", {"a": 1}, {"b": 2}, False))
        self.assertEqual(db.scalar("SELECT count(*) FROM research_jobs"), 1)

    def test_create_limits_active_jobs_and_validates(self):
        self.create("k1")
        self.create("k2")
        with self.assertRaises(PermissionError):
            self.create("k3")
        job = db.row("SELECT * FROM research_jobs WHERE idempotency_key = 'k1'")
        db.execute("UPDATE research_jobs SET status = 'done', completed_at = ? WHERE id = ?", (db.now_iso(), job["id"]))
        self.assertTrue(self.create("k3"))
        with self.assertRaises(ValueError):
            self.create("k4", query="   ")
        with self.assertRaises(LookupError):
            self.create("k5", conversation_id="tidak-ada")
        with self.assertRaises(LookupError):
            self.create("k6", request_message_id="tidak-ada")

    def test_claim_sets_fence_and_lease_and_blocks_second_worker(self):
        job = self.create()
        claimed = rpc.research_job_claim("worker-a", 60)
        self.assertEqual((claimed["id"], claimed["fence"], claimed["attempt"], claimed["lease_owner"]), (job["id"], 1, 1, "worker-a"))
        self.assertIsNone(rpc.research_job_claim("worker-b", 60))  # satu-satunya job sedang di-lease

    def test_claim_respects_global_concurrency_and_prefers_cancel_requested(self):
        a, b, c = self.create("a"), self.create("b", max_active=5), self.create("c", max_active=5)
        db.execute("UPDATE research_jobs SET cancel_requested = 1 WHERE id = ?", (c["id"],))
        first = rpc.research_job_claim("w1", 60, 2)
        self.assertEqual(first["id"], c["id"])
        second = rpc.research_job_claim("w2", 60, 2)
        self.assertEqual(second["id"], a["id"])
        self.assertIsNone(rpc.research_job_claim("w3", 60, 2))  # batas global tercapai
        self.assertEqual(rpc.research_job_claim("w3", 60, 3)["id"], b["id"])

    def test_expired_lease_is_taken_over_with_higher_fence_and_old_holder_is_fenced_out(self):
        self.create()
        old = rpc.research_job_claim("w1", 60)
        db.execute("UPDATE research_jobs SET lease_expires_at = ? WHERE id = ?", (db.now_iso(-1), old["id"]))
        new = rpc.research_job_claim("w2", 60)
        self.assertEqual((new["fence"], new["attempt"], new["lease_owner"]), (2, 2, "w2"))
        self.assertFalse(rpc.research_job_heartbeat(old["id"], old["fence"], 60))
        self.assertFalse(rpc.research_job_checkpoint(old["id"], old["fence"], "searching", {"x": 1}, {}, {}))
        self.assertFalse(rpc.research_job_finish(old["id"], old["fence"], "done"))
        self.assertTrue(rpc.research_job_heartbeat(new["id"], new["fence"], 60))

    def test_checkpoint_merges_with_coalesce_and_validates_status(self):
        self.create()
        job = rpc.research_job_claim("w1", 60)
        self.assertTrue(rpc.research_job_checkpoint(job["id"], job["fence"], "reading", {"step": 2}, None, {"calls": 1}))
        row = db.row("SELECT * FROM research_jobs WHERE id = ?", (job["id"],))
        self.assertEqual((row["status"], row["checkpoint"], row["progress"], row["budget"]), ("reading", {"step": 2}, {}, {"calls": 1}))
        with self.assertRaises(ValueError):
            rpc.research_job_checkpoint(job["id"], job["fence"], "done", None, None, None)

    def test_cancel_request_blocks_heartbeat_and_only_allows_cancelled_finish(self):
        self.create()
        job = rpc.research_job_claim("w1", 60)
        db.execute("UPDATE research_jobs SET cancel_requested = 1 WHERE id = ?", (job["id"],))
        self.assertFalse(rpc.research_job_heartbeat(job["id"], job["fence"], 60))
        self.assertFalse(rpc.research_job_checkpoint(job["id"], job["fence"], "reading", None, None, None))
        self.assertFalse(rpc.research_job_finish(job["id"], job["fence"], "done"))
        self.assertTrue(rpc.research_job_finish(job["id"], job["fence"], "cancelled"))
        row = db.row("SELECT * FROM research_jobs WHERE id = ?", (job["id"],))
        self.assertEqual((row["status"], row["lease_owner"], row["lease_expires_at"]), ("cancelled", None, None))
        self.assertTrue(row["completed_at"])
        self.assertIsNone(rpc.research_job_claim("w2", 60))  # terminal tidak diklaim ulang

    def test_finish_done_stores_result_and_error_json(self):
        self.create()
        job = rpc.research_job_claim("w1", 60)
        result = make_message(self.cid, self.request["id"], "assistant", "laporan")
        self.assertTrue(rpc.research_job_finish(job["id"], job["fence"], "failed", result["id"], {"code": "x"}))
        row = db.row("SELECT * FROM research_jobs WHERE id = ?", (job["id"],))
        self.assertEqual((row["status"], row["result_message_id"], row["error"]), ("failed", result["id"], {"code": "x"}))

    def test_invalid_claim_arguments_raise(self):
        with self.assertRaises(ValueError):
            rpc.research_job_claim("", 60)
        with self.assertRaises(ValueError):
            rpc.research_job_claim("w", 0)
        with self.assertRaises(ValueError):
            rpc.research_job_claim("w", 60, 0)


if __name__ == "__main__":
    unittest.main()
