"""Tool reminder pribadi (tools_reminders.py) pada SQLite :memory: sungguhan: baca, staging, dan apply_operation."""

import unittest
from unittest import mock

import tools_reminders as tr
from store import db


class ReminderTestCase(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)

    def add(self, title, **fields) -> dict:
        return db.insert("personal_reminders", {"title": title, **fields})

    def call(self, name, **args):
        return tr.dispatch_tool_call("u1", name, args)


class ReadToolTests(ReminderTestCase):
    def test_list_orders_by_due_date_with_undated_last_and_filters_status(self) -> None:
        self.add("tanpa tanggal")
        self.add("nanti", due_at="2026-10-20T09:00:00+07:00")
        self.add("dulu", due_at="2026-10-10T09:00:00+07:00")
        self.add("selesai", due_at="2026-10-05T09:00:00+07:00", is_completed=True)
        titles = lambda status: [r["title"] for r in self.call("list_personal_reminders", status=status)[0]["reminders"]]  # noqa: E731
        self.assertEqual(titles("all"), ["selesai", "dulu", "nanti", "tanpa tanggal"])
        self.assertEqual(titles("pending"), ["dulu", "nanti", "tanpa tanggal"])
        self.assertEqual(titles("completed"), ["selesai"])
        first = self.call("list_personal_reminders")[0]["reminders"][0]
        self.assertEqual(set(first), {"id", "title", "detail", "category", "due_at", "is_completed"})
        self.assertIs(first["is_completed"], True)

    def test_list_limit_is_clamped(self) -> None:
        for index in range(60):
            self.add(f"r{index}")
        self.assertEqual(len(self.call("list_personal_reminders", limit=500)[0]["reminders"]), 50)
        self.assertEqual(len(self.call("list_personal_reminders", limit=3)[0]["reminders"]), 3)
        self.assertEqual(len(self.call("list_personal_reminders")[0]["reminders"]), 20)

    def test_get_returns_full_row_or_not_found(self) -> None:
        row = self.add("rapat", detail="lantai 3", tags=["kuliah"])
        result, staged = self.call("get_personal_reminder", reminder_id=row["id"])
        self.assertIsNone(staged)
        self.assertEqual((result["reminder"]["title"], result["reminder"]["tags"], result["reminder"]["priority"]), ("rapat", ["kuliah"], "medium"))
        self.assertEqual(self.call("get_personal_reminder", reminder_id="tidak-ada")[0], {"error": "Reminder tidak ditemukan."})

    def test_unknown_tool_and_internal_error_are_soft(self) -> None:
        self.assertIn("Tool tidak dikenal", self.call("hapus_semua")[0]["error"])
        with mock.patch.object(tr.db, "rows", side_effect=RuntimeError("db mati")):
            self.assertIn("kendala", self.call("list_personal_reminders")[0]["error"])


class StagingTests(ReminderTestCase):
    def test_write_tools_stage_without_touching_the_database(self) -> None:
        row = self.add("rapat")
        cases = (
            ("create_personal_reminder", {"title": "Baru", "due_at": "2026-10-09T09:00:00Z"}, "create"),
            ("update_personal_reminder", {"reminder_id": row["id"], "title": "Ubah"}, "update"),
            ("complete_personal_reminder", {"reminder_id": row["id"]}, "complete"),
            ("delete_personal_reminder", {"reminder_id": row["id"]}, "delete"),
        )
        for name, args, kind in cases:
            with self.subTest(name=name):
                result, staged = self.call(name, **args)
                self.assertEqual(result["status"], "staged")
                self.assertEqual((staged["kind"], staged["resource"]), (kind, "personal_reminder"))
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders"), 1)
        self.assertEqual(db.row("SELECT title, is_completed FROM personal_reminders")["title"], "rapat")

    def test_validation_errors(self) -> None:
        self.assertEqual(self.call("create_personal_reminder", title="  ")[0], {"error": "title wajib diisi."})
        self.assertIn("ISO 8601", self.call("create_personal_reminder", title="x", due_at="besok")[0]["error"])
        for name in ("update_personal_reminder", "complete_personal_reminder", "delete_personal_reminder"):
            self.assertIn("tidak ditemukan", self.call(name, reminder_id="tidak-ada")[0]["error"])
        self.assertIn("tidak ditemukan", self.call("delete_personal_reminder")[0]["error"])  # tanpa id


class ApplyOperationTests(ReminderTestCase):
    def apply(self, kind, payload):
        return tr.apply_operation("u1", {"kind": kind, "resource": "personal_reminder", "payload": payload})

    def test_create_stores_row_with_defaults(self) -> None:
        outcome = self.apply("create", {"title": " Bayar UKT ", "detail": "d", "category": "Kuliah", "due_at": "2026-10-09T09:00:00+07:00"})
        self.assertEqual(outcome["status"], "applied")
        row = db.row("SELECT * FROM personal_reminders WHERE id = ?", (outcome["reminder_id"],))
        self.assertEqual((row["title"], row["detail"], row["category"], row["due_at"]), ("Bayar UKT", "d", "Kuliah", "2026-10-09T09:00:00+07:00"))
        self.assertEqual((row["priority"], row["recurrence"], row["tags"], row["is_completed"]), ("medium", "none", [], False))

    def test_create_validation(self) -> None:
        self.assertEqual(self.apply("create", {"title": "  "})["status"], "failed")
        self.assertEqual(self.apply("create", {"title": "x", "due_at": "bukan tanggal"})["status"], "failed")
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders"), 0)

    def test_update_changes_only_given_fields_and_bumps_updated_at(self) -> None:
        row = self.add("lama", detail="detail lama", category="A", updated_at="2020-01-01T00:00:00.000000+00:00")
        self.assertEqual(self.apply("update", {"reminder_id": row["id"], "title": "baru"})["status"], "applied")
        after = db.row("SELECT * FROM personal_reminders WHERE id = ?", (row["id"],))
        self.assertEqual((after["title"], after["detail"], after["category"]), ("baru", "detail lama", "A"))
        self.assertGreater(after["updated_at"], "2021")
        self.assertEqual(self.apply("update", {"reminder_id": row["id"]})["status"], "failed")  # tidak ada perubahan

    def test_complete_and_uncomplete_set_completed_at(self) -> None:
        row = self.add("rapat")
        self.assertEqual(self.apply("complete", {"reminder_id": row["id"]})["status"], "applied")
        done = db.row("SELECT is_completed, completed_at FROM personal_reminders")
        self.assertEqual(done["is_completed"], True)
        self.assertTrue(done["completed_at"])
        self.apply("complete", {"reminder_id": row["id"], "is_completed": False})
        reopened = db.row("SELECT is_completed, completed_at FROM personal_reminders")
        self.assertEqual((reopened["is_completed"], reopened["completed_at"]), (False, None))

    def test_delete(self) -> None:
        row = self.add("rapat")
        self.assertEqual(self.apply("delete", {"reminder_id": row["id"]})["status"], "applied")
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders"), 0)

    def test_unknown_kind_missing_id_and_unknown_reminder_fail(self) -> None:
        row = self.add("rapat")
        self.assertIn("kind tidak dikenal", self.apply("bakar", {"reminder_id": row["id"]})["detail"])
        self.assertEqual(self.apply("delete", {})["detail"], "reminder_id tidak ada.")
        self.assertIn("tidak ditemukan", self.apply("delete", {"reminder_id": "tidak-ada"})["detail"])
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders"), 1)

    def test_database_failure_is_reported_as_failed(self) -> None:
        with mock.patch.object(tr.db, "insert", side_effect=RuntimeError("db mati")):
            outcome = self.apply("create", {"title": "x"})
        self.assertEqual(outcome["status"], "failed")


if __name__ == "__main__":
    unittest.main()
