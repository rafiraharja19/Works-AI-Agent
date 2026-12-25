"""Temuan audit 35.9: mode jadwal (C1), jadwal (C2), penurunan mode (C3), dan run coding agent (C4) pada giliran Bot."""

import asyncio
import dataclasses
import unittest
from unittest import mock

import auto_mode
import bot_policy
import main
import plan_mode
import run_context
import tools_coding_agent
import tools_schedule
import work_mode
from chat_pipeline import resume_response
from fastapi.testclient import TestClient
from store import agent_runs, bot_teams, bots, db
from store import jobs as job_store


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.alpha = bot_teams.create_team("alpha", "Alpha", default_work_mode="auto", allowed_tools=["schedule_manage", "write_file"])
        self.bravo = bot_teams.create_team("bravo", "Bravo", default_work_mode="auto")
        self.bot = bots.create_bot(self.alpha["id"], "one", "One")
        self.peer = bots.create_bot(self.alpha["id"], "two", "Two")
        self.other = bots.create_bot(self.bravo["id"], "three", "Three")

    def conversation(self, key, team=None, bot=None):
        db.execute(
            "INSERT INTO conversations (id, title, created_at, updated_at, team_id, bot_id) VALUES (?, 't', ?, ?, ?, ?)",
            (key, db.now_iso(), db.now_iso(), team["id"] if team else "umum", bot["id"] if bot else None),
        )
        return key

    def enter(self, *, bot=True, channel="desktop", side_chat=False, work=None, route=None):
        """Pasang konteks seperti giliran sungguhan: kebijakan Bot dipotret di awal."""
        conversation_id = self.conversation(f"turn-{channel}-{bot}-{side_chat}", self.alpha, self.bot) if bot else self.conversation("turn-plain")
        context = run_context.RunContext(channel=channel, task_id="t1", conversation_id=conversation_id, work_mode=work, route=route, is_side_chat=side_chat, side_chat_id="s1" if side_chat else None)
        if bot:
            policy = bot_policy.resolve(self.alpha["id"], self.bot["id"], channel)
            context = dataclasses.replace(context, team_id=policy.team_id, bot_id=policy.bot_id, bot_policy=policy)
        token = run_context.set_current(context)
        self.addCleanup(run_context._current.reset, token)
        return conversation_id


class ScheduleScopeTests(Case):
    def setUp(self):
        super().setUp()

        def job(name, team=None, bot=None):
            return job_store.create_job(name, "x", "daily", {"time": "07:00"}, team_id=team and team["id"], bot_id=bot and bot["id"])["id"]

        self.jobs = {
            "own": job("own", self.alpha, self.bot), "team": job("team", self.alpha), "peer": job("peer", self.alpha, self.peer),
            "bravo": job("bravo", self.bravo, self.other), "plain": job("plain"),
        }

    def call(self, **args):
        return tools_schedule.dispatch_schedule_tool_call("schedule_manage", args)[0]

    def test_a_bot_turn_only_reaches_its_team_and_its_own_jobs(self):
        self.enter()
        listed = self.call(action="list")
        self.assertEqual(sorted(item["name"] for item in listed["jobs"]), ["own", "team"])
        self.assertEqual(listed["total"], 2)
        for name in ("peer", "bravo", "plain"):
            for action in ("get", "pause", "resume", "run_now", "delete"):
                response = self.call(action=action, job_id=self.jobs[name])
                self.assertEqual(response.get("error"), "not_found", (name, action, response))
        self.assertIn("job", self.call(action="get", job_id=self.jobs["team"]))
        self.assertIn("__approval__", self.call(action="pause", job_id=self.jobs["own"]))

    def test_apply_refuses_a_job_outside_the_bot_scope(self):
        self.enter()
        self.assertEqual(tools_schedule.apply({"action": "delete", "job_id": self.jobs["bravo"]}).get("error"), "not_found")
        self.assertIsNotNone(job_store.get_job(self.jobs["bravo"]))

    def test_a_side_chat_of_a_bot_is_scoped_too(self):
        self.enter(side_chat=True)
        self.assertEqual(self.call(action="get", job_id=self.jobs["bravo"]).get("error"), "not_found")

    def test_a_plain_chat_still_sees_every_job(self):
        self.enter(bot=False)
        self.assertEqual(self.call(action="list")["total"], 5)
        self.assertIn("job", self.call(action="get", job_id=self.jobs["bravo"]))


class CodingAgentScopeTests(Case):
    def setUp(self):
        super().setUp()

        def run(name, conversation_id):
            worktree = {"id": name, "path": name, "branch": name, "base_commit": "abc"}
            return agent_runs.create("claude", "repo", worktree, name, conversation_id=conversation_id)["id"]

        self.runs = {
            "own": run("own", self.conversation("own", self.alpha, self.bot)),
            "team": run("team", self.conversation("team", self.alpha)),
            "peer": run("peer", self.conversation("peer", self.alpha, self.peer)),
            "bravo": run("bravo", self.conversation("bravo", self.bravo, self.other)),
            "plain": run("plain", self.conversation("plain")),
            "gone": run("gone", None),
        }
        for patcher in (
            mock.patch("external_agents.enabled", return_value=True),
            mock.patch("worktrees.diff", return_value={"patch": "p", "files": [], "sensitive": [], "stat": "", "truncated": False}),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def call(self, **args):
        return tools_coding_agent.dispatch_coding_agent_tool_call("coding_agent", args)[0]

    def test_a_bot_turn_only_reaches_runs_of_its_own_scope(self):
        self.enter()
        self.assertEqual(sorted(row["title"] for row in self.call(action="status")["runs"]), ["own", "team"])
        for name in ("peer", "bravo", "plain", "gone"):
            for action in ("status", "diff", "stop", "merge"):
                response = self.call(action=action, run_id=self.runs[name])
                self.assertEqual(response.get("error"), "run_not_found", (name, action, response))
            self.assertEqual(agent_runs.get(self.runs[name])["status"], "running")
        self.assertEqual(self.call(action="diff", run_id=self.runs["team"])["patch"], "p")
        self.assertEqual(self.call(action="stop", run_id=self.runs["own"])["status"], "cancelled")

    def test_a_plain_chat_and_the_settings_stop_still_reach_every_run(self):
        self.enter(bot=False)
        self.assertEqual(len(self.call(action="status")["runs"]), 6)
        self.assertEqual(self.call(action="diff", run_id=self.runs["bravo"])["patch"], "p")
        self.assertEqual(tools_coding_agent.stop_run(self.runs["bravo"])["status"], "cancelled")


class LoweredModeTests(Case):
    def assert_mode(self, conversation_id, mode):
        self.assertEqual(work_mode.get(conversation_id), mode)
        self.assertEqual(auto_mode.active(conversation_id, "desktop"), mode == "auto")
        self.assertEqual(plan_mode.is_active(conversation_id), mode == "plan")

    def test_lowering_the_team_applies_to_the_next_action(self):
        for lowered in ("manual", "plan"):
            with self.subTest(lowered):
                bot_teams.update_team(self.alpha["id"], default_work_mode="auto")
                db.execute("DELETE FROM conversations")
                conversation_id = self.enter()
                self.assertEqual(work_mode.get(conversation_id), "auto")
                bot_teams.update_team(self.alpha["id"], default_work_mode=lowered)
                self.assert_mode(conversation_id, lowered)

    def test_lowering_the_bot_applies_to_a_side_chat_too(self):
        conversation_id = self.enter(side_chat=True)
        bots.update_bot(self.bot["id"], work_mode_override="plan")
        self.assert_mode(conversation_id, "plan")

    def test_raising_waits_for_the_next_turn(self):
        bot_teams.update_team(self.alpha["id"], default_work_mode="manual")
        conversation_id = self.enter()
        bot_teams.update_team(self.alpha["id"], default_work_mode="auto")
        self.assert_mode(conversation_id, "manual")


class ScheduleModeTests(Case):
    """C1: giliran jadwal milik Bot memakai yang paling sempit antara mode jadwal dan mode Bot."""

    def job(self, mode=None, bot=True, **kwargs):
        team, owner = (self.alpha["id"], self.bot["id"]) if bot else (None, None)
        return job_store.create_job("j", "x", "daily", {"time": "07:00"}, team_id=team, bot_id=owner, mode=mode, **kwargs)

    def scheduled(self, mode, team_mode="auto"):
        bot_teams.update_team(self.alpha["id"], default_work_mode=team_mode)
        db.execute("DELETE FROM conversations")
        job = self.job(mode)
        return job, self.enter(channel="scheduler", work=mode, route=job["id"])

    def test_the_narrower_of_schedule_and_bot_mode_applies(self):
        for job_mode, bot_mode, expected in (("plan", "auto", "plan"), ("manual", "auto", "manual"), ("auto", "manual", "manual"), ("auto", "plan", "plan"), ("full_access", "auto", "auto")):
            with self.subTest(job=job_mode, bot=bot_mode):
                _, conversation_id = self.scheduled(job_mode, bot_mode)
                self.assertEqual(work_mode.get(conversation_id), expected)
                self.assertEqual(plan_mode.is_active(conversation_id), expected == "plan")
                self.assertEqual(auto_mode.active(conversation_id, "scheduler"), expected == "auto")

    def test_raising_the_schedule_mid_turn_waits(self):
        job, conversation_id = self.scheduled("manual")
        job_store.update_job(job["id"], {"mode": "auto"})
        self.assertEqual(work_mode.get(conversation_id), "manual")

    def test_raising_the_bot_mid_turn_never_opens_full_access(self):
        _, _conversation_id = self.scheduled("full_access")
        run_context.current().outcome[work_mode.TURN_MODE_KEY] = "full_access"  # seperti RunManager: mode job
        bot_teams.update_team(self.alpha["id"], default_work_mode="full_access")
        self.assertFalse(work_mode.full_access_active())

    def test_a_continuation_of_a_bot_chat_ignores_the_stored_chat_mode(self):
        conversation_id = self.enter(channel="scheduler", work="manual")  # lanjutan otomatis chat desktop, tanpa job
        self.assertEqual(work_mode.get(conversation_id), "auto")

    def test_an_answered_card_keeps_the_schedule_mode(self):
        conversation_id = self.conversation("sched", self.alpha, self.bot)
        db.execute("UPDATE conversations SET origin_channel = 'scheduler', work_mode = 'manual' WHERE id = ?", (conversation_id,))
        pending = {"conversation_id": conversation_id, "id": "p1", "state": {"model": "x", "contents": []}}

        async def answer():
            run_context.set_current(run_context.RunContext(channel="desktop", task_id="t2", conversation_id=conversation_id))
            stream = resume_response._stream_ask_user_response(pending, [{"question": "q", "selected": ["a"]}])
            async for frame in stream:
                if "generating" in frame:
                    break
            mode = work_mode.get(conversation_id)
            await stream.aclose()
            return mode

        self.assertEqual(asyncio.run(answer()), "manual")

    def test_a_new_bot_schedule_starts_with_the_bot_mode(self):
        for team_mode, override, expected in (("auto", None, "auto"), ("auto", "plan", "plan"), ("manual", None, "manual"), ("full_access", None, "auto")):
            with self.subTest(team=team_mode, override=override):
                bot_teams.update_team(self.alpha["id"], default_work_mode=team_mode)
                bots.update_bot(self.bot["id"], work_mode_override=override)
                self.assertEqual(self.job()["mode"], expected)
        self.assertEqual(self.job("plan")["mode"], "plan")
        self.assertEqual(self.job(bot=False)["mode"], "manual")

    def test_the_api_defaults_to_the_bot_mode_and_reports_it(self):
        client = TestClient(main.app)
        body = {"name": "j", "instruction": "x", "schedule_kind": "daily", "schedule_spec": {"time": "07:00"}}
        bot_job = client.post("/api/schedule/jobs", json={**body, "team_id": self.alpha["id"], "bot_id": self.bot["id"]}).json()
        plain = client.post("/api/schedule/jobs", json=body).json()
        self.assertEqual((bot_job["mode"], plain["mode"]), ("auto", "manual"))
        listed = {item["id"]: item["bot_mode"] for item in client.get("/api/schedule/jobs").json()["jobs"]}
        self.assertEqual(listed, {bot_job["id"]: "auto", plain["id"]: None})
        self.assertEqual(client.get(f"/api/schedule/jobs/{bot_job['id']}").json()["bot_mode"], "auto")

    def test_the_agent_card_names_the_schedule_mode_and_cannot_change_it(self):
        job = self.job("plan")
        self.enter()
        card = tools_schedule.dispatch_schedule_tool_call("schedule_manage", {"action": "run_now", "job_id": job["id"], "mode": "full_access"})[0]
        self.assertIn("Mode: plan", card["__approval__"]["preview"])
        self.assertEqual(job_store.get_job(job["id"])["mode"], "plan")
        self.assertNotIn("mode", tools_schedule.SCHEDULE_MANAGE.parameters["properties"])


if __name__ == "__main__":
    unittest.main()
