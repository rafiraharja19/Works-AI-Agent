"""Uji offline kontrak fail-closed dan operasi pohon murni Phase 292."""

import asyncio
import os
import unittest
from contextlib import ExitStack
from unittest import mock

import tree_mode
import context_manager
from chat_pipeline import stream_response
from fastapi import HTTPException
from routers import conversation_tree
from schemas import ConversationTreeTargetRequest
from test_support_patching import patch_main


class _Result:
    def __init__(self, data=None):
        self.data = data


class _Probe:
    def limit(self, _value):
        return self

    def execute(self):
        return _Result([])


class _Db:
    def table(self, _name):
        return self

    def select(self, _fields):
        return _Probe()

    def rpc(self, name, params):
        self.rpc_name, self.params = name, params
        return _Probe()


class ConversationTreeModeTests(unittest.TestCase):
    def setUp(self):
        tree_mode.reset_capability_cache()

    def tearDown(self):
        tree_mode.reset_capability_cache()

    def test_flag_off_is_legacy_without_db_probe(self):
        with mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "off"}):
            self.assertFalse(tree_mode.enabled(mock.Mock()))

    def test_flag_on_requires_and_caches_capability_probe(self):
        db = _Db()
        with mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on"}):
            self.assertTrue(tree_mode.enabled(db))
            self.assertEqual(db.rpc_name, "conversation_active_path")
            self.assertTrue(tree_mode.enabled(mock.Mock()))

    def test_missing_column_fails_closed(self):
        db = mock.Mock()
        db.table.return_value.select.return_value.limit.return_value.execute.side_effect = Exception("column active_leaf_id does not exist")
        with mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on"}):
            self.assertFalse(tree_mode.enabled(db))


class _InMemoryTree:
    """Pohon kecil tanpa DB untuk menguji parent dan CAS pada pipeline."""

    def __init__(self, *, cas_result: bool = True) -> None:
        self.rows: list[dict] = []
        self.cas_result = cas_result
        self.cas_calls: list[tuple[str, str | None, str]] = []

    def insert(self, **payload):
        row = {"id": f"m-{len(self.rows) + 1}", "created_at": f"2026-10-09T10:00:0{len(self.rows)}Z", **payload}
        self.rows.append(row)
        return row

    def advance(self, conversation_id: str, expected: str | None, new: str) -> bool:
        self.cas_calls.append((conversation_id, expected, new))
        return self.cas_result


def _answer_stream(**_kwargs):
    yield "Jawaban uji."


async def _collect_stream(**kwargs) -> list[str]:
    return [frame async for frame in stream_response._stream_chat_response(**kwargs)]


class ConversationTreePipelineTests(unittest.TestCase):
    """Kontrak cabang diuji dengan pohon in-memory; tidak ada koneksi layanan."""

    def _stream(self, tree: _InMemoryTree, **overrides) -> list[str]:
        active_path_calls = overrides.pop("_active_path_calls", None)
        path_to_message = overrides.pop("_path_to_message", None)
        conversation = {
            "id": "c-1", "running_summary": None, "active_leaf_id": "leaf-awal",
            "summary_leaf_id": None, "title": "", "archived": False,
        }
        args = {
            "message": "Pesan baru", "conversation": conversation, "user_name": "Uji",
            "file_refs": [], "file_context": None, "current_user": {"user_id": "u-1"},
            "temporary_file_paths": [], "protocol_version": 1,
            "tree_parent_id": "leaf-awal", "tree_expected_leaf_id": "leaf-awal",
        }
        args.update(overrides)
        with ExitStack() as stack:
            # Semua nama pipeline ditambal melalui helper lintas router/pipeline.
            for name, replacement in {
                "tree_mode_enabled": lambda: True,
                "get_active_path": lambda _cid: (active_path_calls.append(_cid) if active_path_calls is not None else None) or [],
                "get_path_to_message": path_to_message or (lambda _cid, _mid: []),
                "list_conversation_files": lambda *_args: [],
                "preferences_block_for": lambda *_args: "",
                "set_ai_status": lambda *_args, **_kwargs: True,
                "touch_conversation": lambda *_args: None,
                "schedule_summary_refresh": lambda *_args, **_kwargs: None,
                "_maybe_generate_title": lambda **_kwargs: None,
                "AccountMemory": lambda: mock.Mock(auto_save=lambda *_args: []),
                "generate_agentic_stream": _answer_stream,
                "insert_message": tree.insert,
                "advance_active_leaf": tree.advance,
            }.items():
                stack.enter_context(patch_main(name, replacement))
            stack.enter_context(mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}))
            return asyncio.run(_collect_stream(**args))

    def _prepare(self, *, regenerate_of=None, edit_of=None, target_rows=None) -> dict:
        targets = iter(target_rows or [])
        with ExitStack() as stack:
            stack.enter_context(patch_main("tree_mode_enabled", lambda: True))
            stack.enter_context(patch_main("check_burst_guard", lambda *_args: True))
            stack.enter_context(patch_main("check_and_increment", lambda *_args: True))
            stack.enter_context(patch_main("get_or_create_conversation", lambda **_kwargs: {
                "id": "c-1", "active_leaf_id": "leaf-awal", "running_summary": None,
            }))
            stack.enter_context(patch_main("get_owned_message", lambda *_args: next(targets)))
            return stream_response._prepare_chat_stream(
                message="Pesan pengganti", conversation_id="c-1", incognito="false", history="[]",
                files=[], file_url=None, file_references=None, user_name="Uji", repair_hint=None,
                x_response_protocol=None, current_user={"user_id": "u-1"},
                regenerate_of=regenerate_of, edit_of=edit_of,
            )

    def test_flag_off_rejects_branch_but_normal_prepare_stays_legacy(self):
        with mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "off"}):
            with mock.patch.object(stream_response, "tree_mode_enabled", return_value=False):
                with self.assertRaisesRegex(Exception, "tree_disabled"):
                    stream_response._prepare_chat_stream(
                        message="", conversation_id="c-1", incognito="false", history="[]", files=[], file_url=None,
                        file_references=None, user_name="Uji", repair_hint=None, x_response_protocol=None,
                        current_user={"user_id": "u-1"}, regenerate_of="a-1",
                    )
                with ExitStack() as stack:
                    stack.enter_context(patch_main("check_burst_guard", lambda *_args: True))
                    stack.enter_context(patch_main("check_and_increment", lambda *_args: True))
                    stack.enter_context(patch_main("get_or_create_conversation", lambda **_kwargs: {
                        "id": "c-1", "active_leaf_id": "ignored", "running_summary": None,
                    }))
                    prepared = stream_response._prepare_chat_stream(
                        message="Pesan linear", conversation_id="c-1", incognito="false", history="[]", files=[], file_url=None,
                        file_references=None, user_name="Uji", repair_hint=None, x_response_protocol=None,
                        current_user={"user_id": "u-1"},
                    )
                self.assertIsNone(prepared["tree_parent_id"])
                self.assertFalse(prepared["tree_context_explicit"])
        with self.assertRaisesRegex(Exception, "invalid_branch_target"):
            stream_response._prepare_chat_stream(
                message="x", conversation_id="c-1", incognito="false", history="[]", files=[], file_url=None,
                file_references=None, user_name="Uji", repair_hint=None, x_response_protocol=None,
                current_user={"user_id": "u-1"}, regenerate_of="a-1", edit_of="u-1",
            )

    def test_incognito_rejects_branch(self):
        with self.assertRaisesRegex(Exception, "tree_incognito_unsupported"):
            stream_response._prepare_chat_stream(
                message="x", conversation_id=None, incognito="true", history="[]", files=[], file_url=None,
                file_references=None, user_name="Uji", repair_hint=None, x_response_protocol=None,
                current_user={"user_id": "u-1"}, regenerate_of="a-1",
            )

    def test_normal_turn_freezes_parent_and_advances_twice(self):
        tree = _InMemoryTree()
        self._stream(tree)
        self.assertEqual(tree.rows[0]["role"], "user")
        self.assertEqual(tree.rows[0]["parent_id"], "leaf-awal")
        self.assertEqual(tree.rows[1]["role"], "assistant")
        self.assertEqual(tree.rows[1]["parent_id"], tree.rows[0]["id"])
        self.assertEqual(tree.cas_calls, [("c-1", "leaf-awal", "m-1"), ("c-1", "m-1", "m-2")])

    def test_regenerate_uses_parent_context_and_leaf_at_request_start(self):
        prepared = self._prepare(
            regenerate_of="a-target",
            target_rows=[
                {"id": "a-target", "role": "assistant", "parent_id": "u-target"},
                {"id": "u-target", "role": "user", "parent_id": "root", "content": "Pertanyaan lama"},
            ],
        )
        self.assertTrue(prepared["skip_user_persist"])
        self.assertEqual(prepared["tree_parent_id"], "u-target")
        self.assertEqual(prepared["tree_context_leaf_id"], "root")
        self.assertTrue(prepared["tree_context_explicit"])
        self.assertEqual(prepared["tree_expected_leaf_id"], "leaf-awal")

        tree = _InMemoryTree()
        seen_history: list[list[dict]] = []
        original_build_context = context_manager.build_context

        def capture_context(**kwargs):
            seen_history.append(kwargs["history"])
            return original_build_context(**kwargs)

        with patch_main("build_context", capture_context):
            self._stream(
                tree, message="Pertanyaan lama", tree_parent_id="u-target",
                tree_expected_leaf_id="leaf-awal", tree_context_leaf_id="root",
                tree_context_explicit=True, skip_user_persist=True,
                _path_to_message=lambda _cid, _mid: [{"id": "root", "role": "user", "content": "Konteks akar"}],
            )
        self.assertEqual([row["text"] for row in seen_history[0]], ["Konteks akar"])
        self.assertEqual([row["role"] for row in tree.rows], ["assistant"])
        self.assertEqual(tree.rows[0]["parent_id"], "u-target")
        self.assertEqual(tree.cas_calls, [("c-1", "leaf-awal", "m-1")])

    def test_regenerate_rejects_non_assistant_target(self):
        with self.assertRaisesRegex(Exception, "invalid_branch_target"):
            self._prepare(regenerate_of="u-target", target_rows=[
                {"id": "u-target", "role": "user", "parent_id": "root", "content": "Bukan jawaban"},
            ])

    def test_edit_of_root_keeps_explicit_empty_history(self):
        prepared = self._prepare(edit_of="u-root", target_rows=[
            {"id": "u-root", "role": "user", "parent_id": None, "content": "Awal"},
        ])
        self.assertTrue(prepared["tree_context_explicit"])
        self.assertIsNone(prepared["tree_context_leaf_id"])
        tree = _InMemoryTree()
        active_path_calls: list[str] = []
        self._stream(
            tree, tree_parent_id=None, tree_context_leaf_id=None,
            tree_context_explicit=True, _active_path_calls=active_path_calls,
        )
        self.assertEqual(active_path_calls, [])

    def test_cas_loss_keeps_answer_saved_without_error(self):
        tree = _InMemoryTree(cas_result=False)
        frames = self._stream(tree)
        self.assertEqual([row["role"] for row in tree.rows], ["user", "assistant"])
        self.assertTrue(any('"type": "done"' in frame for frame in frames))
        self.assertEqual(len(tree.cas_calls), 2)


class ConversationTreeEndpointTests(unittest.TestCase):
    def test_active_branch_hides_foreign_message_and_returns_active_path(self):
        body = ConversationTreeTargetRequest(message_id="m-1")
        with patch_main("tree_mode_enabled", lambda: True), patch_main(
            "get_owned_message", side_effect=HTTPException(status_code=404, detail="not found")
        ):
            with self.assertRaises(HTTPException) as raised:
                asyncio.run(conversation_tree.activate_branch("c-1", body, {"user_id": "u-1"}))
        self.assertEqual(raised.exception.status_code, 404)

        with ExitStack() as stack:
            stack.enter_context(patch_main("tree_mode_enabled", lambda: True))
            stack.enter_context(patch_main("get_owned_message", lambda *_args: {"id": "m-1"}))
            stack.enter_context(patch_main("set_active_branch", lambda *_args: "leaf-2"))
            stack.enter_context(patch_main("get_active_path", lambda *_args: [{"id": "root"}, {"id": "leaf-2"}]))
            result = asyncio.run(conversation_tree.activate_branch("c-1", body, {"user_id": "u-1"}))
        self.assertEqual(result["active_leaf_id"], "leaf-2")
        self.assertEqual([row["id"] for row in result["messages"]], ["root", "leaf-2"])

    def test_tree_endpoint_is_disabled_when_flag_or_capability_is_off(self):
        body = ConversationTreeTargetRequest(message_id="m-1")
        with patch_main("tree_mode_enabled", lambda: False):
            with self.assertRaises(HTTPException) as raised:
                asyncio.run(conversation_tree.activate_branch("c-1", body, {"user_id": "u-1"}))
        self.assertEqual(raised.exception.status_code, 409)


class ConversationTreeIsolationTests(ConversationTreePipelineTests):
    """Ringkasan dan file dari cabang lain tidak boleh masuk konteks (audit Claude, iterasi 2)."""

    def _summary_seen(self, path_ids: list[str], summary_leaf_id: str) -> list:
        seen: list = []
        original_build_context = context_manager.build_context

        def capture_context(**kwargs):
            seen.append(kwargs.get("summary"))
            return original_build_context(**kwargs)

        conversation = {
            "id": "c-1", "running_summary": "Ringkasan cabang A", "active_leaf_id": path_ids[-1],
            "summary_leaf_id": summary_leaf_id, "title": "", "archived": False,
        }
        rows = [{"id": mid, "role": "user", "content": f"isi {mid}"} for mid in path_ids]
        with patch_main("build_context", capture_context):
            self._stream(_InMemoryTree(), conversation=conversation, tree_parent_id=path_ids[-1],
                         tree_expected_leaf_id=path_ids[-1], tree_context_leaf_id=path_ids[-1],
                         tree_context_explicit=True, _path_to_message=lambda _cid, _mid: rows)
        return seen

    def test_summary_from_other_branch_is_ignored(self):
        self.assertEqual(self._summary_seen(["root", "b-1"], "a-9"), [None])

    def test_summary_on_active_path_is_used(self):
        self.assertEqual(self._summary_seen(["root", "a-9", "a-10"], "a-9"), ["Ringkasan cabang A"])

    def test_file_memory_only_lists_files_on_active_path(self):
        import chat_file_memory

        db = mock.Mock()
        query = db.table.return_value.select.return_value.eq.return_value.eq.return_value.eq.return_value
        query.in_.return_value.order.return_value.limit.return_value.execute.return_value.data = [{"id": "f-1"}]
        db.rpc.return_value.execute.return_value.data = [{"id": "root"}, {"id": "u-2"}]
        with mock.patch.object(tree_mode, "enabled", lambda *_args: True):
            rows = chat_file_memory.list_conversation_files("u-1", "c-1", db=db)
        self.assertEqual(rows, [{"id": "f-1"}])
        query.in_.assert_called_once_with("message_id", ["root", "u-2"])

        db.rpc.return_value.execute.return_value.data = []
        with mock.patch.object(tree_mode, "enabled", lambda *_args: True):
            self.assertEqual(chat_file_memory.list_conversation_files("u-1", "c-1", db=db), [])


class ConversationTreeResumeTests(unittest.TestCase):
    def test_resume_state_tree_keys_are_validated(self):
        import resume_guard
        import test_stream_offload as harness

        state = harness._pending()["state"]
        self.assertEqual(resume_guard.validate_resumable_state({**state, "tree_parent_id": "u-1"})["tree_parent_id"], "u-1")
        for bad in ("", 5):
            with self.assertRaises(ValueError):
                resume_guard.validate_resumable_state({**state, "tree_parent_id": bad})

    def test_resume_answer_is_saved_on_the_paused_branch(self):
        import httpx
        import main
        import test_stream_offload as harness

        pending = harness._pending()
        pending["state"].update({"tree_parent_id": "u-cabang-lama", "tree_expected_leaf_id": "u-cabang-lama"})
        saved, finalized = [], []

        def insert(**kwargs):
            saved.append(kwargs)
            return harness._insert_message(**kwargs)

        def finalize(
            _user_id, conversation_id, _pending_id, _attempt_id, expected_leaf,
            message, receipt, unread=True,
        ):
            row = insert(
                conversation_id=conversation_id,
                role="assistant",
                **message,
            )
            finalized.append((conversation_id, expected_leaf, row["id"], unread))
            return {
                "outcome": "finalized",
                "receipt": {
                    **receipt,
                    "message_id": row["id"],
                },
            }

        async def run():
            with mock.patch("tree_mode.enabled", return_value=True), harness._stream_patches({
                "load_pending_tool_call": mock.Mock(side_effect=lambda *args: pending),
                "claim_pending_tool_call": mock.Mock(side_effect=lambda *args, **kwargs: {**pending, "attempt_id": "a1"}),
                "insert_message": insert,
                "finalize_pending_tool_call": finalize,
                "get_active_path": mock.Mock(return_value=[{"id": "u-cabang-lama", "conversation_id": "conversation-1", "role": "user"}]),
                "get_or_create_conversation": mock.Mock(return_value={"id": "conversation-1", "active_leaf_id": "u-cabang-lama"}),
            }):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://uji.local",
                                             trust_env=False) as client:
                    return await client.post("/api/chat/ask-user-response", json={
                        "pending_id": "pending-1", "answers": [{"question": "Kapan?", "selected": ["Pagi"]}]})

        response = asyncio.run(run())
        self.assertEqual(response.status_code, 200)
        assistant = [row for row in saved if row["role"] == "assistant"]
        self.assertEqual(assistant[-1]["parent_id"], "u-cabang-lama")
        # Finalisasi atomik membawa fence cabang ke RPC yang menyimpan jawaban.
        self.assertEqual(finalized, [("conversation-1", "u-cabang-lama", "message-assistant", True)])


class ConversationForkTests(unittest.TestCase):
    def _fork(self, conversation, path, *, max_messages=500):
        import conversations

        inserted, cas = [], []

        def insert_message(**kwargs):
            row = {"id": f"baru-{len(inserted) + 1}", **kwargs}
            inserted.append(row)
            return row

        db = mock.Mock()
        db.table.return_value.insert.return_value.execute.return_value.data = [{"id": "c-fork", "title": "x"}]
        with ExitStack() as stack:
            stack.enter_context(mock.patch.object(conversations, "supabase", db))
            stack.enter_context(mock.patch.object(conversations, "get_path_to_message", lambda *_args: path))
            stack.enter_context(mock.patch.object(conversations, "insert_message", insert_message))
            stack.enter_context(mock.patch.object(conversations, "advance_active_leaf", lambda *args: cas.append(args) or True))
            stack.enter_context(mock.patch.object(conversations, "get_active_path", lambda _cid: inserted))
            result = conversations.fork_conversation_from_message(conversation, "m-2", "u-1", max_messages=max_messages)
        return result, inserted, cas, db

    PATH = [
        {"id": "m-1", "parent_id": None, "role": "user", "content": "Halo", "attachments": [{"name": "a.pdf"}]},
        {"id": "m-2", "parent_id": "m-1", "role": "assistant", "content": "Hai", "segments": [{"kind": "text"}],
         "response_protocol_version": 2},
    ]

    def test_fork_remaps_parents_and_keeps_payload_without_copying_files(self):
        result, inserted, cas, db = self._fork({"id": "c-1", "title": "Belajar", "archived": False}, self.PATH)
        db.table.return_value.insert.assert_called_once_with({"user_id": "u-1", "title": "Cabang dari Belajar"})
        self.assertEqual([row["parent_id"] for row in inserted], [None, "baru-1"])
        self.assertEqual(inserted[1]["segments"], [{"kind": "text"}])
        self.assertEqual(inserted[0]["attachments"], [{"name": "a.pdf"}])
        self.assertEqual(cas, [("c-fork", None, "baru-1"), ("c-fork", "baru-1", "baru-2")])
        self.assertFalse(result["attachments_copied"])
        db.table.return_value.update.assert_called_once()
        self.assertIsNotNone(db.table.return_value.update.call_args.args[0]["last_message_at"])
        db.table.return_value.update.return_value.eq.assert_called_once_with("id", "c-fork")

    def test_fork_rejects_archived_and_too_long_paths(self):
        with self.assertRaises(HTTPException) as archived:
            self._fork({"id": "c-1", "title": "x", "archived": True}, self.PATH)
        self.assertEqual(archived.exception.status_code, 409)
        with self.assertRaises(HTTPException) as too_long:
            self._fork({"id": "c-1", "title": "x", "archived": False}, self.PATH, max_messages=1)
        self.assertEqual(too_long.exception.status_code, 413)


if __name__ == "__main__":
    unittest.main()
