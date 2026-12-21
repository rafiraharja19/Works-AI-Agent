"""Fase 35.4: cakupan team_id/bot_id (jobs, webhooks, workflows, Inbox, usage_calls), budget berlapis per tim,
bisu/jam tenang per tim, routing kanal remote, dan perintah /tim (/team).
"""

from __future__ import annotations

import asyncio
import json
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import budget_guard
import main
import notifier
import provider_router
import request_context
import run_context
import scheduler as scheduler_mod
import team_runtime
import webhooks
import workflows
from conversations import get_or_create_conversation
from store import app_settings, bot_teams, bots, db, remote as remote_store, usage_calls
from store import jobs as job_store
from store import whatsapp as wa_store
from telegram_gateway import TelegramGateway
from whatsapp_gateway import WhatsAppGateway


def _utc(year: int, month: int, day: int, hour: int = 12, minute: int = 0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=timezone.utc)


def _spend(usd: float, *, day: str | None = None, team_id: str | None = None, bot_id: str | None = None) -> None:
    usage_calls.record(
        day=day or provider_router.today(),
        provider_id="p",
        model_id="m",
        input_tokens=10,
        output_tokens=5,
        cached=0,
        written=0,
        cost_usd=usd,
        team_id=team_id,
        bot_id=bot_id,
    )


class _FakeTelegramClient:
    def __init__(self) -> None:
        self.sent: list[dict] = []

    async def call(self, method: str, **params):
        if method == "sendMessage":
            self.sent.append(params)
            return {"message_id": len(self.sent)}
        return {}

    async def close(self) -> None:
        return None


class _FakeLayer:
    def __init__(self) -> None:
        self.calls: list[dict] = []

    async def receive_message(self, principal, text, **kwargs):
        cid = kwargs.get("conversation_id") or f"conv-{len(self.calls) + 1}"
        self.calls.append({"principal": principal, "text": text, **kwargs})
        return SimpleNamespace(id=f"run-{len(self.calls)}", conversation_id=cid, status="completed", task=None, events=[])

    async def subscribe(self, run_id: str, after: int = 0):
        yield 'data: {"type": "token", "text": "ok"}\n\n'
        yield 'data: {"type": "done"}\n\n'

    def stop(self, run_id: str) -> bool:
        return True

    async def pending_approval(self, conversation_id: str):
        return None


class _FakeSidecar:
    def __init__(self) -> None:
        self.commands: list[dict] = []

    async def send(self, payload: dict) -> None:
        self.commands.append(payload)


class TeamRuntimeBaseCase(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        budget_guard._logged.clear()
        webhooks.rate_limiter.reset()
        webhooks.failure_limiter.reset()
        webhooks._running.clear()
        workflows._drivers.clear()
        workflows._agent_runs.clear()
        self.team_a = bot_teams.create_team("video", "Video Creation", max_usd_per_month=10.0)
        self.team_b = bot_teams.create_team("coding", "Coding", max_usd_per_month=20.0)
        self.bot_a = bots.create_bot(self.team_a["id"], "narrator", "Narrator", max_usd_per_month_override=4.0)
        self.bot_a2 = bots.create_bot(self.team_a["id"], "editor", "Editor")
        self.bot_b = bots.create_bot(self.team_b["id"], "reviewer", "Reviewer")
        self.client = TestClient(main.app)


class ScopingAndUsageTests(TeamRuntimeBaseCase):
    def test_usage_calls_auto_tags_team_and_bot_from_context(self) -> None:
        request_context.begin_usage_context("chat", None, team_id=self.team_a["id"], bot_id=self.bot_a["id"])
        usage_calls.record(
            day="2026-12-21", provider_id="p", model_id="m", input_tokens=1, output_tokens=2, cached=0, written=0, cost_usd=0.5
        )
        row = db.row("SELECT team_id, bot_id, cost_usd FROM usage_calls ORDER BY id DESC LIMIT 1")
        self.assertEqual((row["team_id"], row["bot_id"]), (self.team_a["id"], self.bot_a["id"]))

        # Fallback ke run_context bila begin_usage_context belum membawa team_id/bot_id.
        request_context.begin_usage_context("chat", None)
        tok = run_context.set_current(run_context.RunContext(channel="scheduler", team_id=self.team_b["id"], bot_id=self.bot_b["id"]))
        try:
            usage_calls.record(
                day="2026-12-21", provider_id="p", model_id="m", input_tokens=1, output_tokens=2, cached=0, written=0, cost_usd=0.75
            )
        finally:
            run_context.set_current(run_context.RunContext())
            del tok
        row2 = db.row("SELECT team_id, bot_id FROM usage_calls ORDER BY id DESC LIMIT 1")
        self.assertEqual((row2["team_id"], row2["bot_id"]), (self.team_b["id"], self.bot_b["id"]))

    def test_conversations_inherit_team_and_bot_from_run_context(self) -> None:
        tok = run_context.set_current(run_context.RunContext(channel="telegram", team_id=self.team_a["id"], bot_id=self.bot_a["id"]))
        try:
            conv = get_or_create_conversation(None)
        finally:
            run_context.set_current(run_context.RunContext())
            del tok
        self.assertEqual((conv["team_id"], conv["bot_id"]), (self.team_a["id"], self.bot_a["id"]))

    def test_jobs_api_scoping_validation_and_execution_passthrough(self) -> None:
        r_default = self.client.post(
            "/api/schedule/jobs",
            json={"name": "Default", "instruction": "Hi", "schedule_kind": "interval", "schedule_spec": {"every_minutes": 60}},
        )
        self.assertEqual(r_default.status_code, 201)
        self.assertEqual((r_default.json()["team_id"], r_default.json()["bot_id"]), ("umum", None))

        r_a = self.client.post(
            "/api/schedule/jobs",
            json={
                "name": "Video recap",
                "instruction": "Summarize",
                "schedule_kind": "interval",
                "schedule_spec": {"every_minutes": 60},
                "team_id": self.team_a["id"],
                "bot_id": self.bot_a["id"],
            },
        )
        self.assertEqual(r_a.status_code, 201)
        self.assertEqual((r_a.json()["team_id"], r_a.json()["bot_id"]), (self.team_a["id"], self.bot_a["id"]))

        # Mismatch bot/team ditolak.
        r_bad = self.client.post(
            "/api/schedule/jobs",
            json={
                "name": "Mismatch",
                "instruction": "Hi",
                "schedule_kind": "interval",
                "schedule_spec": {"every_minutes": 60},
                "team_id": self.team_b["id"],
                "bot_id": self.bot_a["id"],
            },
        )
        self.assertEqual(r_bad.status_code, 400)

        listed_a = self.client.get(f"/api/schedule/jobs?team_id={self.team_a['id']}").json()["jobs"]
        self.assertEqual([j["name"] for j in listed_a], ["Video recap"])
        listed_bot = self.client.get(f"/api/schedule/jobs?bot_id={self.bot_a['id']}").json()["jobs"]
        self.assertEqual([j["name"] for j in listed_bot], ["Video recap"])

        # default_start_run meneruskan team_id & bot_id ke channel layer.
        fake = _FakeLayer()
        with mock.patch("channels.layer", fake):
            asyncio.run(scheduler_mod.default_start_run(r_a.json()))
        self.assertEqual((fake.calls[0]["team_id"], fake.calls[0]["bot_id"]), (self.team_a["id"], self.bot_a["id"]))

    def test_webhooks_api_scoping_and_execution_passthrough(self) -> None:
        h_def = self.client.post("/api/hooks", json={"name": "Default hook", "instruction": "Run"})
        self.assertEqual(h_def.status_code, 201)
        self.assertEqual((h_def.json()["team_id"], h_def.json()["bot_id"]), ("umum", None))

        h_a = self.client.post(
            "/api/hooks",
            json={"name": "Video hook", "instruction": "Render", "team_id": self.team_a["id"], "bot_id": self.bot_a["id"]},
        )
        self.assertEqual(h_a.status_code, 201)
        self.assertEqual((h_a.json()["team_id"], h_a.json()["bot_id"]), (self.team_a["id"], self.bot_a["id"]))

        bad = self.client.post(
            "/api/hooks",
            json={"name": "Bad hook", "instruction": "Render", "team_id": self.team_b["id"], "bot_id": self.bot_a["id"]},
        )
        self.assertEqual(bad.status_code, 400)

        filtered = self.client.get(f"/api/hooks?team_id={self.team_a['id']}&bot_id={self.bot_a['id']}").json()["hooks"]
        self.assertEqual([h["name"] for h in filtered], ["Video hook"])

        fake = _FakeLayer()
        row = webhooks.get(h_a.json()["id"])
        with mock.patch("channels.layer", fake):
            asyncio.run(webhooks.default_start_run(row, "payload"))
        self.assertEqual((fake.calls[0]["team_id"], fake.calls[0]["bot_id"]), (self.team_a["id"], self.bot_a["id"]))

    def test_workflows_api_scoping_and_run_copy(self) -> None:
        steps = [{"id": "s1", "type": "agent", "instruction": "Do work"}]
        wf_a = self.client.post(
            "/api/workflows",
            json={"name": "Video WF", "steps": steps, "team_id": self.team_a["id"], "bot_id": self.bot_a["id"]},
        )
        self.assertEqual(wf_a.status_code, 201)
        wf_b = self.client.post("/api/workflows", json={"name": "Coding WF", "steps": steps, "team_id": self.team_b["id"]})
        self.assertEqual(wf_b.status_code, 201)

        listed = self.client.get(f"/api/workflows?team_id={self.team_a['id']}").json()["workflows"]
        self.assertEqual([w["name"] for w in listed], ["Video WF"])

        fake = _FakeLayer()
        async def _scenario():
            with mock.patch("channels.layer", fake):
                run = workflows.start(wf_a.json()["id"], "hello")
                await asyncio.sleep(0.05)
                await workflows.shutdown()
                return run

        run = asyncio.run(_scenario())
        self.assertEqual((run["team_id"], run["bot_id"]), (self.team_a["id"], self.bot_a["id"]))
        self.assertEqual((fake.calls[0]["team_id"], fake.calls[0]["bot_id"]), (self.team_a["id"], self.bot_a["id"]))

        runs_a = self.client.get(f"/api/workflows/runs?team_id={self.team_a['id']}").json()["runs"]
        runs_b = self.client.get(f"/api/workflows/runs?team_id={self.team_b['id']}").json()["runs"]
        self.assertEqual(len(runs_a), 1)
        self.assertEqual(len(runs_b), 0)

    def test_inbox_enrichment_and_filtering(self) -> None:
        conv_a = db.insert("conversations", {"title": "Video task", "team_id": self.team_a["id"], "bot_id": self.bot_a["id"]})
        conv_b = db.insert("conversations", {"title": "Code task", "team_id": self.team_b["id"], "bot_id": self.bot_b["id"]})
        q = json.dumps([{"question": "Proceed?", "options": [{"label": "Allow"}]}])
        db.execute(
            "INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES ('pa', ?, 'write_file', '{}', ?)",
            (conv_a["id"], q),
        )
        db.execute(
            "INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES ('pb', ?, 'write_file', '{}', ?)",
            (conv_b["id"], q),
        )

        items_a = self.client.get(f"/api/inbox?team_id={self.team_a['id']}").json()["items"]
        self.assertEqual(len(items_a), 1)
        self.assertEqual(items_a[0]["team_id"], self.team_a["id"])
        self.assertEqual(items_a[0]["team_name"], "Video Creation")
        self.assertEqual(items_a[0]["bot_id"], self.bot_a["id"])
        self.assertEqual(items_a[0]["bot_name"], "Narrator")

        items_bot = self.client.get(f"/api/inbox?bot_id={self.bot_b['id']}").json()["items"]
        self.assertEqual([i["id"] for i in items_bot], ["question:pb"])


class LayeredBudgetTests(TeamRuntimeBaseCase):
    def test_team_budget_blocks_only_that_team_and_bot_budget_only_that_bot(self) -> None:
        # Team A spent $4.50 on bot_a (bot_a limit = $4.00, team_a limit = $10.00).
        _spend(4.5, team_id=self.team_a["id"], bot_id=self.bot_a["id"])
        for trigger in ("schedule", "proactive", "webhook", "workflow", "look_around", "auto_continue"):
            self.assertEqual(
                budget_guard.block_reason(trigger, team_id=self.team_a["id"], bot_id=self.bot_a["id"]),
                "budget_exceeded",
                msg=trigger,
            )
            # Bot lain di Team A masih boleh jalan!
            self.assertIsNone(budget_guard.block_reason(trigger, team_id=self.team_a["id"], bot_id=self.bot_a2["id"]))
            # Team B tidak terpengaruh!
            self.assertIsNone(budget_guard.block_reason(trigger, team_id=self.team_b["id"], bot_id=self.bot_b["id"]))

        # Habiskan budget Team A ($10.00).
        _spend(5.5, team_id=self.team_a["id"], bot_id=self.bot_a2["id"])
        self.assertEqual(budget_guard.block_reason("schedule", team_id=self.team_a["id"]), "budget_exceeded")
        self.assertEqual(budget_guard.block_reason("schedule", team_id=self.team_a["id"], bot_id=self.bot_a2["id"]), "budget_exceeded")
        # Team B tetap jalan!
        self.assertIsNone(budget_guard.block_reason("schedule", team_id=self.team_b["id"]))
        # Chat manual pemilik tetap jalan!
        self.assertIsNone(budget_guard.block_reason("chat", team_id=self.team_a["id"], bot_id=self.bot_a["id"]))
        self.assertIsNone(budget_guard.block_reason("owner_chat", team_id=self.team_a["id"], bot_id=self.bot_a["id"]))

        # Habiskan budget global -> semua Team tertahan.
        app_settings.update_settings({"max_usd_per_month": 10.0})
        self.assertEqual(budget_guard.block_reason("schedule", team_id=self.team_b["id"]), "budget_exceeded")
        self.assertEqual(budget_guard.block_reason("webhook", team_id=self.team_b["id"], bot_id=self.bot_b["id"]), "budget_exceeded")
        self.assertIsNone(budget_guard.block_reason("chat", team_id=self.team_b["id"]))

    def test_budget_guard_is_fail_closed_for_automatic_triggers(self) -> None:
        with mock.patch.object(usage_calls, "month_cost", side_effect=RuntimeError("db down")):
            self.assertEqual(budget_guard.block_reason("schedule"), "budget_exceeded")
            self.assertEqual(budget_guard.block_reason("webhook", team_id=self.team_a["id"]), "budget_exceeded")
            self.assertIsNone(budget_guard.block_reason("chat", team_id=self.team_a["id"]))

    def test_scheduler_holds_only_exhausted_team_job(self) -> None:
        now = _utc(2026, 12, 21, 10, 0)
        past_spec = {"at": "2026-12-21T09:00:00+00:00"}
        job_a = job_store.create_job("Job A", "Run A", "once", past_spec, team_id=self.team_a["id"], now=_utc(2026, 12, 21, 8, 0))
        job_b = job_store.create_job("Job B", "Run B", "once", past_spec, team_id=self.team_b["id"], now=_utc(2026, 12, 21, 8, 0))
        _spend(10.0, team_id=self.team_a["id"])

        started: list[str] = []

        async def _fake_start(job):
            started.append(job["id"])
            return SimpleNamespace(id=f"r-{job['id']}", status="completed", conversation_id=None, task=None, events=[])

        sched = scheduler_mod.Scheduler(start_run=_fake_start)

        async def _run():
            created = await sched.tick(now)
            await sched.wait_idle()
            return created

        created = asyncio.run(_run())
        self.assertEqual(len(created), 1)
        self.assertEqual(started, [job_b["id"]])
        self.assertEqual(job_store.get_job(job_a["id"])["status"], "active")

    def test_webhook_and_workflow_respect_team_budget(self) -> None:
        hook_a = webhooks.create("Hook A", "Do A", team_id=self.team_a["id"])
        hook_b = webhooks.create("Hook B", "Do B", team_id=self.team_b["id"])
        wf_a = workflows.create_workflow("WF A", [{"id": "s1", "type": "agent", "instruction": "Hi"}], team_id=self.team_a["id"])
        _spend(10.0, team_id=self.team_a["id"])

        async def _fake_start(row, text):
            return SimpleNamespace(id="run-b", task=None, status="completed", conversation_id=None, events=[])

        with mock.patch.object(webhooks, "default_start_run", new=_fake_start):
            r_a = self.client.post(f"/api/hooks/{hook_a['id']}", headers={"Authorization": f"Bearer {hook_a['token']}"}, content=b"{}")
            r_b = self.client.post(f"/api/hooks/{hook_b['id']}", headers={"Authorization": f"Bearer {hook_b['token']}"}, content=b"{}")
        self.assertEqual((r_a.status_code, r_a.json()["detail"]["code"]), (503, "budget_exceeded"))
        self.assertEqual(r_b.status_code, 202)

        r_wf = self.client.post(f"/api/workflows/{wf_a['id']}/run", json={})
        self.assertEqual((r_wf.status_code, r_wf.json()["detail"]["code"]), (503, "budget_exceeded"))

    def test_team_budget_80_and_100_notifications_deduped_and_visible_in_inbox(self) -> None:
        now = _utc(2026, 12, 21, 10, 0)
        _spend(8.0, day="2026-12-10", team_id=self.team_a["id"])  # 80% dari $10
        self.assertEqual(budget_guard.check_thresholds(now, team_id=self.team_a["id"]), 80)
        self.assertIsNone(budget_guard.check_thresholds(now, team_id=self.team_a["id"]))

        status_a = self.client.get(f"/api/settings/budget/status?team_id={self.team_a['id']}").json()
        self.assertEqual((status_a["team_id"], status_a["state"], status_a["pct"]), (self.team_a["id"], "near", 80))

        _spend(2.5, day="2026-12-12", team_id=self.team_a["id"])  # 105%
        self.assertEqual(budget_guard.check_thresholds(now, team_id=self.team_a["id"]), 100)
        self.assertIsNone(budget_guard.check_thresholds(now, team_id=self.team_a["id"]))

        notes = job_store.list_notifications(team_id=self.team_a["id"])
        self.assertEqual(len(notes), 4)  # 80% & 100% × (history, desktop)
        self.assertEqual(len(job_store.list_notifications(team_id=self.team_b["id"])), 0)

        inbox_a = self.client.get(f"/api/inbox?team_id={self.team_a['id']}").json()
        self.assertEqual(inbox_a["count"], 0)  # budget alert tidak menaikkan lencana kartu izin
        self.assertEqual([i["kind"] for i in inbox_a["items"]], ["budget", "budget"])
        self.assertEqual(self.client.get(f"/api/inbox?team_id={self.team_b['id']}").json()["items"], [])


class QuietHoursAndMuteTests(TeamRuntimeBaseCase):
    def test_muted_team_silences_background_but_allows_urgent_escalations(self) -> None:
        bot_teams.update_team(self.team_a["id"], muted=True)
        with mock.patch("push_web.notify_event") as push_mock:
            id_desktop = job_store.add_notification("desktop", "completed", "Done", "Body", team_id=self.team_a["id"])
            id_hist = job_store.add_notification("history", "completed", "Done", "Body", team_id=self.team_a["id"])
            self.assertEqual(id_desktop, 0)
            self.assertGreater(id_hist, 0)
            push_mock.assert_not_called()
            hist_row = db.row("SELECT delivered_at FROM notifications WHERE id = ?", (id_hist,))
            self.assertIsNotNone(hist_row["delivered_at"])

            # Eskalasi penting tetap dikirim!
            id_urgent = job_store.add_notification("desktop", "needs_approval", "Approve", "Now", team_id=self.team_a["id"])
            self.assertGreater(id_urgent, 0)
            push_mock.assert_called_once()

    def test_quiet_hours_overnight_and_same_day(self) -> None:
        bot_teams.update_team(self.team_a["id"], quiet_hours={"start": "22:00", "end": "07:00", "timezone": "UTC"})
        self.assertTrue(team_runtime.is_quiet_hours(bot_teams.get_team(self.team_a["id"]), _utc(2026, 12, 21, 23, 30)))
        self.assertTrue(team_runtime.is_quiet_hours(bot_teams.get_team(self.team_a["id"]), _utc(2026, 12, 22, 6, 59)))
        self.assertFalse(team_runtime.is_quiet_hours(bot_teams.get_team(self.team_a["id"]), _utc(2026, 12, 22, 12, 0)))

        # Saat jam tenang, desktop ditahan; di luar jam tenang, desktop terkirim.
        self.assertEqual(
            job_store.add_notification("desktop", "proactive", "Tip", "Later", team_id=self.team_a["id"], now=_utc(2026, 12, 21, 23, 0)),
            0,
        )
        self.assertGreater(
            job_store.add_notification("desktop", "proactive", "Tip", "Now", team_id=self.team_a["id"], now=_utc(2026, 12, 22, 10, 0)),
            0,
        )

    def test_telegram_delivery_holds_queued_non_essential_for_muted_team(self) -> None:
        remote_store.allow_telegram_id(111)
        db.execute(
            "INSERT INTO notifications (channel, event, title, body, team_id) VALUES ('telegram', 'completed', 'Bg', 'Done', ?)",
            (self.team_a["id"],),
        )
        db.execute(
            "INSERT INTO notifications (channel, event, title, body, team_id) VALUES ('telegram', 'needs_approval', 'Ask', 'Urgent', ?)",
            (self.team_a["id"],),
        )
        bot_teams.update_team(self.team_a["id"], muted=True)
        tg_client = _FakeTelegramClient()
        gw = TelegramGateway(tg_client, channel_layer=_FakeLayer())
        sent = asyncio.run(gw.deliver_notifications())
        self.assertEqual(sent, 1)
        self.assertEqual(len(tg_client.sent), 1)
        self.assertIn("Urgent", tg_client.sent[0]["text"])


class ChannelRoutingAndTeamCommandTests(TeamRuntimeBaseCase):
    def test_default_routing_and_channel_routes_priority(self) -> None:
        self.assertEqual(team_runtime.resolve_channel_team("telegram", 999), "umum")
        bot_teams.update_team(self.team_b["id"], channel_routes={"telegram": True})
        bot_teams.update_team(self.team_a["id"], channel_routes={"telegram": [123]})
        # Pengirim spesifik (123) menang atas bawaan kanal.
        self.assertEqual(team_runtime.resolve_channel_team("telegram", 123), self.team_a["id"])
        self.assertEqual(team_runtime.resolve_channel_team("telegram", 456), self.team_b["id"])

        # Tim arsip diabaikan dalam routing.
        archived_team = bot_teams.create_team("old-team", "Old Team", channel_routes={"whatsapp": ["62811111111"]})
        bot_teams.archive_team(archived_team["id"])
        self.assertEqual(team_runtime.resolve_channel_team("whatsapp", "62811111111"), "umum")

    def test_telegram_tim_command_switching_rejection_and_full_access_block(self) -> None:
        chat_id = 777001
        remote_store.allow_telegram_id(chat_id)
        archived = bot_teams.create_team("legacy", "Legacy Team")
        bot_teams.archive_team(archived["id"])

        tg_client = _FakeTelegramClient()
        layer = _FakeLayer()
        gw = TelegramGateway(tg_client, channel_layer=layer)

        def send(text: str):
            msg = {"message": {"chat": {"id": chat_id, "type": "private"}, "from": {"id": chat_id}, "text": text}}
            asyncio.run(gw.handle_update(msg))

        # Pesan pertama jatuh ke "umum".
        send("hello")
        self.assertEqual(layer.calls[-1]["team_id"], "umum")

        # Pindah ke Video Creation lewat /tim (case-insensitive nama).
        send("/tim video creation")
        self.assertIn("Switched to team Video Creation", tg_client.sent[-1]["text"])
        self.assertIsNone(remote_store.get_chat_conversation(chat_id))
        send("make script")
        self.assertEqual(layer.calls[-1]["team_id"], self.team_a["id"])

        # Alias /team lewat slug.
        send("/team coding")
        self.assertIn("Switched to team Coding", tg_client.sent[-1]["text"])
        send("review diff")
        self.assertEqual(layer.calls[-1]["team_id"], self.team_b["id"])

        # Team tak dikenal & arsip ditolak tanpa memindahkan sesi.
        send("/tim unknown-team")
        self.assertIn("not found", tg_client.sent[-1]["text"])
        self.assertEqual(team_runtime.resolve_channel_team("telegram", chat_id), self.team_b["id"])

        send("/tim legacy")
        self.assertIn("archived", tg_client.sent[-1]["text"])
        self.assertEqual(team_runtime.resolve_channel_team("telegram", chat_id), self.team_b["id"])

        # Eskalasi full_access dari kanal remote selalu ditolak!
        send("/tim coding full_access")
        self.assertIn("full_access", tg_client.sent[-1]["text"])
        send("/mode full_access")
        self.assertIn("full_access", tg_client.sent[-1]["text"])
        denied_rows = db.rows("SELECT decision FROM audit_log WHERE tool IN ('telegram_team_switch', 'telegram_mode') AND decision = 'denied'")
        self.assertGreaterEqual(len(denied_rows), 2)

    def test_whatsapp_tim_command_and_full_access_block(self) -> None:
        number = "628123456789"
        wa_store.update_settings({"whatsapp_acknowledged": True, "whatsapp_enabled": True, "whatsapp_allowed_numbers": [number]})
        sidecar = _FakeSidecar()
        layer = _FakeLayer()
        gw = WhatsAppGateway(channel_layer=layer)
        gw.sidecar = sidecar

        def send(text: str):
            event = {"type": "message", "chat": f"{number}@s.whatsapp.net", "sender": f"{number}@s.whatsapp.net", "text": text}
            asyncio.run(gw.handle_message(event))

        send("hi")
        self.assertEqual(layer.calls[-1]["team_id"], "umum")

        send("/tim video")
        self.assertIn("Switched to team Video Creation", sidecar.commands[-1]["text"])
        send("draft intro")
        self.assertEqual(layer.calls[-1]["team_id"], self.team_a["id"])

        send("/tim video full_access")
        self.assertIn("full_access", sidecar.commands[-1]["text"])
        send("/mode full_access")
        self.assertIn("full_access", sidecar.commands[-1]["text"])

    def test_scoped_conversation_id_prevents_cross_team_reuse(self) -> None:
        conv_a = db.insert("conversations", {"team_id": self.team_a["id"]})
        self.assertEqual(team_runtime.scoped_conversation_id(conv_a["id"], self.team_a["id"]), conv_a["id"])
        self.assertIsNone(team_runtime.scoped_conversation_id(conv_a["id"], self.team_b["id"]))


if __name__ == "__main__":
    unittest.main()
