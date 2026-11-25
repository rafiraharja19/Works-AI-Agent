"""25.7 (asal 22.3-d): `usage_call_style`, pencatatan level per panggilan, dan statistik `GET /api/usage/style`. SQLite nyata, hitungan manual."""

import json
import shutil
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
import provider_router
import request_context
import style_stats
from store import db, migrate, retention, usage_calls


def day(offset: int = 0) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=offset)).strftime("%Y-%m-%d")


class StyleCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        provider_router.upsert_provider("p", "openai_compat", "P", base_url="https://p.test")
        provider_router.upsert_model("priced", "p")
        db.execute("UPDATE provider_models SET input_usd_per_mtok = 3.0, output_usd_per_mtok = 15.0 WHERE model_id = 'priced'")
        provider_router.upsert_model("free", "p")
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.set_ratio(None)

    def set_ratio(self, value, raw=None):
        path = Path(self.tmp.name) / "ratio.json"
        path.write_text(raw if raw is not None else json.dumps({"terse_vs_brief": value}), encoding="utf-8")
        patcher = mock.patch.object(style_stats, "RATIO_FILE", path)
        patcher.start()
        self.addCleanup(patcher.stop)

    def call(self, conv, turn, out, *, style=None, model="priced", engine="works", d=None):
        """Satu panggilan lewat jalur produksi `record`. ``style`` None = di luar jalur chat (level tidak diketahui)."""
        request_context.begin_usage_context("chat", conv)
        if style is not None:
            request_context.set_usage_style({"response_length": "standard", "coding_rules": "off", "high_risk_skipped": 0, "rules_applied": 0, **style})
        if conv:
            db.execute("INSERT OR IGNORE INTO conversations (id, title) VALUES (?, 't')", (conv,))
            for n in range(turn):  # turn_no = jumlah pesan user
                db.execute("INSERT OR IGNORE INTO messages (id, conversation_id, role, content) VALUES (?, ?, 'user', 'x')", (f"{conv}-u{n}", conv))
        usage_calls.record(day=d or day(), provider_id="p", model_id=model, input_tokens=10, output_tokens=out, cached=0, written=0,
                           cost_usd=None, engine=engine)

    def level(self, window, axis, name):
        return next(row for row in window[axis] if row["level"] == name)


class MigrationTests(StyleCase):
    def test_table_matches_approved_ddl(self):
        cols = {r["name"]: r for r in db.rows("PRAGMA table_info(usage_call_style)")}
        self.assertEqual(list(cols), ["usage_call_id", "response_length", "coding_rules", "high_risk_skipped", "rules_applied", "level_known"])
        self.assertEqual(cols["usage_call_id"]["pk"], 1)
        self.assertEqual(cols["response_length"]["dflt_value"], "'standard'")
        self.assertEqual(cols["coding_rules"]["dflt_value"], "'off'")
        self.assertEqual((cols["response_length"]["notnull"], cols["coding_rules"]["notnull"]), (1, 1))
        fk = db.rows("PRAGMA foreign_key_list(usage_call_style)")[0]
        self.assertEqual((fk["table"], fk["from"], fk["to"], fk["on_delete"]), ("usage_calls", "usage_call_id", "id", "CASCADE"))

    def test_old_rows_are_backfilled_as_unknown_level(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            root = Path(tmp)
            subset = root / "sampai-0077"
            subset.mkdir()
            for number, path in migrate.migration_files():
                if number <= 77:
                    shutil.copy(path, subset / path.name)
            conn = sqlite3.connect(str(root / "works.db"), isolation_level=None)
            conn.execute("PRAGMA foreign_keys = ON")
            self.assertEqual(migrate.migrate(conn, subset), 77)
            for n in range(3):
                conn.execute("INSERT INTO usage_calls (created_at, day, engine, origin, call_no, output_tokens) VALUES ('t', '2026-01-01', 'works', 'chat', 1, ?)", (n,))
            self.assertEqual(migrate.migrate(conn, Path(shutil.copytree(migrate.MIGRATIONS_DIR, root / "penuh"))), migrate.latest_version())
            rows = conn.execute("SELECT response_length, coding_rules, high_risk_skipped, rules_applied, level_known FROM usage_call_style").fetchall()
            conn.close()
        self.assertEqual(rows, [("standard", "off", 0, 0, 0)] * 3)

    def test_retention_cascades_style_rows(self):
        self.call("c1", 1, 5, style={}, d=day(-400))
        self.call("c1", 1, 5, style={})
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM usage_call_style"), 2)
        db.execute("DELETE FROM usage_calls WHERE day < ?", (day(-30),))
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM usage_call_style"), 1)


class RecordTests(StyleCase):
    def test_every_call_gets_one_style_row(self):
        self.call("c1", 1, 5, style={"response_length": "terse", "coding_rules": "full", "rules_applied": 1})
        self.call(None, 1, 5)  # tanpa konteks gaya
        rows = db.rows("SELECT u.id, s.* FROM usage_calls u JOIN usage_call_style s ON s.usage_call_id = u.id ORDER BY u.id")
        self.assertEqual(len(rows), 2)
        self.assertEqual((rows[0]["response_length"], rows[0]["coding_rules"], rows[0]["rules_applied"], rows[0]["level_known"]), ("terse", "full", 1, 1))
        self.assertEqual((rows[1]["response_length"], rows[1]["level_known"]), ("standard", 0))

    def test_note_turn_reads_terse_text_and_rules(self):
        request_context.begin_usage_context("chat", "c1")
        with mock.patch("account_memory.enabled", return_value=True), \
                mock.patch("account_memory.AccountMemory.active_values", return_value={"response_length": "terse"}), \
                mock.patch("coding_rules.level", return_value="lite"):
            style_stats.note_turn(terse_text="", rules_applied=True)
        ctx = request_context.next_usage_call()
        self.assertEqual(ctx["style"], {"response_length": "terse", "coding_rules": "lite", "high_risk_skipped": 1, "rules_applied": 1})


class RecordRobustnessTests(StyleCase):
    def test_background_call_in_chat_context_is_not_a_style_sample(self):
        request_context.begin_usage_context("chat", "c1")
        request_context.set_usage_style({"response_length": "terse", "coding_rules": "off", "high_risk_skipped": 0, "rules_applied": 0})
        with request_context.provider_call_purpose("memori"):
            usage_calls.record(day=day(), provider_id="p", model_id="priced", input_tokens=1, output_tokens=800, cached=0, written=0, cost_usd=None)
        self.assertEqual(db.scalar("SELECT level_known FROM usage_call_style"), 0)

    def test_bad_style_row_does_not_drop_the_cost_row(self):
        request_context.begin_usage_context("chat", None)
        request_context.set_usage_style({"response_length": "bogus"})
        usage_calls.record(day=day(), provider_id="p", model_id="priced", input_tokens=1, output_tokens=5, cached=0, written=0, cost_usd=None)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM usage_calls"), 1)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM usage_call_style"), 0)


class StatsTests(StyleCase):
    def test_no_data(self):
        out = style_stats.stats("c1")
        for window in (out["conversation"], out["week"]):
            self.assertTrue(all(r["turns"] == 0 and r["avg_output_tokens_per_turn"] is None for r in window["answer"] + window["coding_rules"]))
        self.assertIsNone(out["terse_vs_brief_ratio"])

    def test_one_level_matches_manual_count(self):
        self.call("c1", 1, 100, style={"response_length": "brief"})
        self.call("c1", 1, 50, style={"response_length": "brief"})  # dua panggilan, satu giliran
        self.call("c1", 2, 30, style={"response_length": "brief"})
        brief = self.level(style_stats.stats("c1")["week"], "answer", "brief")
        self.assertEqual((brief["turns"], brief["output_tokens"], brief["avg_output_tokens_per_turn"]), (2, 180, 90.0))
        self.assertIsNone(brief["estimated_saved_tokens"])

    def test_mixed_levels_and_estimates(self):
        self.set_ratio(0.5)
        self.call("c1", 1, 100, style={"response_length": "terse"})
        self.call("c1", 2, 60, style={"response_length": "terse"})
        self.call("c2", 1, 300, style={"response_length": "brief"})
        self.call("c2", 2, 100, style={"coding_rules": "off", "rules_applied": 1})
        self.call("c2", 3, 40, style={"coding_rules": "full", "rules_applied": 1})
        out = style_stats.stats("c1")
        conv, week = out["conversation"], out["week"]
        terse = self.level(conv, "answer", "terse")
        self.assertEqual((terse["turns"], terse["avg_output_tokens_per_turn"]), (2, 80.0))
        # baseline Brief = 80 / (1 - 0.5) = 160; hemat 80 per giliran x 2 giliran = 160 token; harga 15 USD/Mtok
        self.assertEqual((terse["baseline_level"], terse["estimated"], terse["estimated_saved_tokens"], terse["estimated_saved_usd"]), ("brief", True, 160, 0.0024))
        self.assertEqual(self.level(conv, "answer", "brief")["turns"], 0)
        self.assertEqual(self.level(week, "answer", "brief")["avg_output_tokens_per_turn"], 300.0)
        # Coding: level off = semua giliran tanpa aturan terpasang: (100+60+300+100)/4 = 140; full 40 -> hemat 100 token x 1 giliran
        full = self.level(week, "coding_rules", "full")
        self.assertEqual((full["baseline_level"], full["estimated_saved_tokens"], full["estimated_saved_usd"]), ("off", 100, 0.0015))

    def test_terse_without_measured_ratio_has_no_estimate(self):
        self.call("c1", 1, 100, style={"response_length": "terse"})
        terse = self.level(style_stats.stats("c1")["week"], "answer", "terse")
        self.assertEqual(terse["turns"], 1)
        self.assertEqual((terse["estimated"], terse["estimated_saved_tokens"], terse["estimated_saved_usd"]), (False, None, None))

    def test_high_risk_terse_is_excluded_from_terse(self):
        self.set_ratio(0.5)
        self.call("c1", 1, 100, style={"response_length": "terse"})
        self.call("c1", 2, 900, style={"response_length": "terse", "high_risk_skipped": 1})
        terse = self.level(style_stats.stats("c1")["week"], "answer", "terse")
        self.assertEqual((terse["turns"], terse["output_tokens"]), (1, 100))

    def test_coding_level_is_off_when_rules_not_applied(self):
        self.call("c1", 1, 100, style={"coding_rules": "ultra", "rules_applied": 0})  # tidak terpasang = off
        self.call("c1", 2, 40, style={"coding_rules": "ultra", "rules_applied": 1})
        week = style_stats.stats("c1")["week"]
        self.assertEqual(self.level(week, "coding_rules", "off")["output_tokens"], 100)
        self.assertEqual(self.level(week, "coding_rules", "ultra")["output_tokens"], 40)

    def test_old_unknown_and_null_rows_do_not_break_averages(self):
        self.call("c1", 1, 100, style={"response_length": "brief"})
        self.call("c1", 2, 9999)  # level tidak diketahui (level_known=0)
        self.call("c1", 3, None, style={"response_length": "brief"})  # token keluaran NULL
        self.call(None, 1, 500, style={"response_length": "brief"})  # tanpa percakapan: tanpa giliran
        brief = self.level(style_stats.stats("c1")["week"], "answer", "brief")
        self.assertEqual((brief["turns"], brief["output_tokens"], brief["avg_output_tokens_per_turn"]), (1, 100, 100.0))

    def test_cli_engine_rows_count_but_usd_is_null(self):
        self.set_ratio(0.5)
        self.call("c1", 1, 100, style={"response_length": "terse"}, engine="claude_code", model=None)
        terse = self.level(style_stats.stats("c1")["week"], "answer", "terse")
        self.assertEqual((terse["turns"], terse["estimated_saved_tokens"], terse["estimated_saved_usd"]), (1, 100, None))

    def test_model_without_price_has_null_usd(self):
        self.set_ratio(0.5)
        self.call("c1", 1, 100, style={"response_length": "terse"}, model="free")
        terse = self.level(style_stats.stats("c1")["week"], "answer", "terse")
        self.assertEqual((terse["estimated_saved_tokens"], terse["estimated_saved_usd"]), (100, None))

    def test_seven_day_window_boundary_utc(self):
        self.call("c1", 1, 10, style={"response_length": "brief"}, d=day(-6))  # masuk (hari ke-7 termasuk hari ini)
        self.call("c2", 1, 20, style={"response_length": "brief"}, d=day(-7))  # keluar
        out = style_stats.stats("c2")
        self.assertEqual(self.level(out["week"], "answer", "brief")["output_tokens"], 10)
        self.assertEqual(self.level(out["conversation"], "answer", "brief")["output_tokens"], 20)  # percakapan ini tidak dibatasi 7 hari

    def test_ratio_file_ignored_when_invalid(self):
        for raw in ('{"terse_vs_brief": 1}', '{"terse_vs_brief": -0.1}', '{"terse_vs_brief": "0.3"}', "bukan json"):
            self.set_ratio(None, raw=raw)
            self.assertIsNone(style_stats.terse_vs_brief(), raw)

    def test_shipped_ratio_file_is_placeholder_or_valid(self):
        with mock.patch.object(style_stats, "RATIO_FILE", Path(style_stats.__file__).parent / "catalog" / "style_ratio.json"):
            value = style_stats.terse_vs_brief()
        self.assertTrue(value is None or 0 <= value < 1)


class RouteTests(StyleCase):
    def test_route_returns_stats_and_conversation_is_optional(self):
        self.call("c1", 1, 100, style={"response_length": "brief"})
        client = TestClient(main.app)
        week_only = client.get("/api/usage/style")
        self.assertEqual(week_only.status_code, 200, week_only.text)
        self.assertIsNone(week_only.json()["conversation"])
        with_conv = client.get("/api/usage/style", params={"conversation_id": "c1"}).json()
        self.assertEqual(self.level(with_conv["conversation"], "answer", "brief")["turns"], 1)
        self.assertEqual(client.get("/api/usage/style", params={"conversation_id": ""}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
