"""Siapkan: telemetri, kebijakan Bot, rute, riwayat, pemadatan, berkas, dan memori giliran (31e.5)."""

import asyncio
import bot_memory
import bot_policy as bot_policy_mod
import compaction
import dataclasses
import image_edit
import plan_mode
import provider_router
import response_profile
import run_context
import side_proposals
import style_stats
import terse_style
from account_memory import drop_answer_length
from chat_pipeline import auto_compact
from chat_pipeline.sse import _sse
from chat_pipeline.turn.state import TurnDeps, TurnState
from context_manager import FETCH_TURNS
from conversation_status import STATUS_GENERATING
from conversations import save_conversation_summary
from fastapi import HTTPException
from request_context import begin_provider_call_count, begin_usage_context, set_usage_scope
from response_telemetry import ResponseTelemetry
from rollout import COHORT_LEGACY
from typing import Any


def start(st: TurnState, deps: TurnDeps) -> None:
    """Konteks pemakaian, telemetri, dan nilai awal giliran (sebelum apa pun bisa gagal)."""
    # Phase 284 M2: hitung semua panggilan provider giliran ini (observasi; masuk telemetry `provider_calls`).
    begin_provider_call_count()
    st.effective_conv_id = None if st.incognito else st.conversation["id"]
    st.initial_team_id = (
        st.active_bot_policy.team_id if st.active_bot_policy is not None
        else (None if st.incognito else (st.conversation.get("team_id") or run_context.current().team_id))
    )
    initial_bot_id = (
        st.active_bot_policy.bot_id if st.active_bot_policy is not None
        else (None if st.incognito else (st.conversation.get("bot_id") or run_context.current().bot_id))
    )
    begin_usage_context("chat", st.effective_conv_id, team_id=st.initial_team_id, bot_id=initial_bot_id)  # 14c-3, 35.4
    st.telemetry = ResponseTelemetry()
    st.telemetry.record_tree(mode=deps.tree_mode_enabled(), operation=st.tree_operation, path_len=0)
    st.telemetry.record_files(len(st.file_refs))
    # Kohort rollout per permintaan (Phase 12): kohort legacy memakai perilaku lama dan protokol v1.
    if st.rollout_cohort == COHORT_LEGACY:
        st.protocol_version = 1
    st.telemetry.record_rollout(st.rollout_cohort, st.protocol_version)
    st.error_type = "response_error" if st.protocol_version >= 2 else "error"
    # Lampu status sidebar: side chat maupun incognito tidak menyentuh status percakapan induk.
    st.status_conversation_id = None if (st.incognito or st.side_chat_mode) else st.conversation["id"]
    st.status_settled = False
    st.checkpoint_sink: dict[str, Any] = {}
    st.user_message = None


async def route(st: TurnState, deps: TurnDeps):
    """Status awal, kebijakan Bot, gaya jawaban, dan rute model."""
    await asyncio.to_thread(deps.set_ai_status, st.status_conversation_id, STATUS_GENERATING, unread=False)

    st.policy = st.active_bot_policy
    st.policy_ctx_token = None
    if st.policy is None and not st.incognito and st.conversation.get("bot_id") is not None:
        try:
            st.policy = await asyncio.to_thread(bot_policy_mod.resolve_for_conversation, st.conversation, run_context.current().channel)
        except bot_policy_mod.BotPolicyError as exc:
            raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}) from None
    if st.policy is not None:
        set_usage_scope(st.policy.team_id, st.policy.bot_id)
        cur_ctx = run_context.current()
        st.policy_ctx_token = run_context.set_current(dataclasses.replace(
            cur_ctx,
            conversation_id=st.effective_conv_id or cur_ctx.conversation_id,
            side_chat_id=st.side_chat_id,
            is_side_chat=st.side_chat_mode,
            team_id=st.policy.team_id,
            bot_id=st.policy.bot_id,
            bot_policy=st.policy,
        ))
    elif st.initial_team_id is not None:
        cur_ctx = run_context.current()
        if cur_ctx.team_id != st.initial_team_id:
            st.policy_ctx_token = run_context.set_current(dataclasses.replace(
                cur_ctx,
                conversation_id=st.effective_conv_id or cur_ctx.conversation_id,
                team_id=st.initial_team_id,
            ))
    # id percakapan sejak frame pertama: klien perlu tahu id percakapan BARU sebelum stream selesai
    # (stream yang ditinggalkan pengguna harus bisa dipasang kembali). Incognito tidak punya id.
    yield _sse(
        {
            "type": "status",
            "stage": "routing",
            **({"conversation_id": st.effective_conv_id} if st.effective_conv_id else {}),
            **({"side_chat_id": st.side_chat_id} if st.side_chat_id else {}),
        }
    )
    # Kebiasaan ringkas terpelajar (Phase 145); incognito tidak membaca riwayat apa pun.
    # 31c.4: ``policy.style`` sudah memuat Bot > Team > "Answer length"; permintaan di pesan ini menang.
    st.account_length = None if st.incognito else await asyncio.to_thread(response_profile.account_length)
    st.style_setting = st.policy.style if st.policy is not None else response_profile.resolve_answer_style(account_length=st.account_length)
    st.answer_style = response_profile.resolve_answer_style(st.message, bot_style=st.style_setting)
    if st.answer_style == "short":
        prefers_brief = True
    elif st.answer_style == "detailed" or st.account_length or st.incognito:
        prefers_brief = False
    else:
        prefers_brief = await asyncio.to_thread(deps.prefers_brief_for_user)
    st.route = deps.classify_message(
        message=st.message,
        has_file=bool(st.file_refs),
        file_count=len(st.file_refs),
        prefers_brief=prefers_brief,
    )
    st.edit_sources: list = []
    # 37.2: percakapan bermesin tidak pernah jatuh ke loop Works; incognito dan side chat tetap loop Works.
    st.engine_id = None if (st.incognito or st.side_chat_mode) else st.conversation.get("engine_id")
    if st.engine_id:
        deps.engine_turn.check_turn(has_files=bool(st.file_refs or st.upload_candidates))
        st.route = deps.engine_turn.route_for(st.route, st.engine_id, st.conversation.get("engine_model"))
    if st.route.task_kind in ("TEXT", "IMAGE_GEN") and not st.side_chat_mode and not st.engine_id:
        # 15.2-f: permintaan mengubah gambar (lampiran atau gambar buatan sebelumnya) masuk jalur IMAGE_GEN sebagai edit.
        st.edit_sources = await asyncio.to_thread(image_edit.resolve_sources, st.message, st.upload_candidates, st.conversation["id"])
        if st.edit_sources and st.route.task_kind != "IMAGE_GEN":
            st.route = dataclasses.replace(st.route, task_kind="IMAGE_GEN")
    if st.route.task_kind == "TTS":  # kata kunci TTS ("bacakan") tidak punya jalur sendiri: giliran ini teks biasa, jadi /model dan peran tetap berlaku (21.7-8, AB-03-17)
        st.route = dataclasses.replace(st.route, task_kind="TEXT")
    st.primary_role_model = None
    if st.route.task_kind == "TEXT" and not st.engine_id:
        turn_has_image = provider_router.turn_has_image(st.file_refs)
        st.primary_role_model = await asyncio.to_thread(provider_router.primary_role_model, turn_has_image)
        # 15.3-d: model pilihan pengguna untuk percakapan ini (/model) menang atas rute dan peran.
        overridden = await asyncio.to_thread(provider_router.apply_conversation_model, st.route, st.conversation.get("model_override"), turn_has_image)
        if overridden is not st.route:
            st.route = overridden
        elif st.policy is not None and st.policy.model is not None:
            bot_overridden = await asyncio.to_thread(provider_router.apply_conversation_model, st.route, st.policy.model, turn_has_image)
            if bot_overridden is not st.route:
                st.route = bot_overridden
            else:
                st.route = await provider_router.apply_turn_role_async(st.route, turn_has_image)
        else:
            # opt-in: hanya bila `role_routes` berisi peran agent_step; giliran bergambar lebih dulu memakai peran vision bila ada
            st.route = await provider_router.apply_turn_role_async(st.route, turn_has_image)
    st.telemetry.record_route(st.route)


async def context(st: TurnState, deps: TurnDeps):
    """Riwayat, pemadatan, berkas tersimpan, memori, dan kemampuan."""
    yield _sse({"type": "status", "stage": "context"})
    full_path = None
    if st.incognito or st.side_chat_mode:
        st.history = st.client_history
    elif deps.tree_mode_enabled() and st.tree_context_explicit:
        # Nilai None pada operasi cabang berarti titik konteks adalah akar,
        # bukan instruksi untuk kembali ke jalur aktif yang mungkin lain.
        full_path = (
            await asyncio.to_thread(deps.get_path_to_message, st.conversation["id"], st.tree_context_leaf_id)
            if st.tree_context_leaf_id else []
        )
        st.history = [side_proposals.history_turn(row) for row in full_path[-FETCH_TURNS:]]
    elif deps.tree_mode_enabled():
        full_path = await asyncio.to_thread(deps.get_active_path, st.conversation["id"])
        st.history = [side_proposals.history_turn(row) for row in full_path[-FETCH_TURNS:]]
    else:
        st.history = await asyncio.to_thread(deps.get_recent_messages, conversation_id=st.conversation["id"], limit=FETCH_TURNS)
    st.telemetry.record_tree(mode=deps.tree_mode_enabled(), operation=st.tree_operation, path_len=len(st.history or []))
    side_proposals.taint_from_history(st.history)  # D-12: kartu bersumber web -> giliran tercemar (gerbang learning.untrusted_source)
    def _turn_context() -> tuple:
        summary = None if st.side_chat_mode else st.conversation.get("running_summary")
        if summary and deps.tree_mode_enabled() and st.conversation.get("summary_leaf_id"):
            path_ids = {str(turn.get("id")) for turn in (full_path or st.history or []) if isinstance(turn, dict)}
            if str(st.conversation.get("summary_leaf_id")) not in path_ids:
                summary = None
        turns = st.history
        if summary and st.conversation.get("compact_upto"):
            # 15.3-c: pesan yang sudah terangkum lewat /compact tidak dikirim lagi sebagai riwayat (hanya bila ringkasannya ikut dipakai).
            turns = compaction.visible_history(st.history, st.conversation["compact_upto"], st.conversation.get("summary_upto"))
        return turns, summary, deps.build_context(
            current_message=st.message, history=turns, current_intent=st.route.intent, summary=summary, models=models,
        )

    models = [m for m in (st.route.model, *st.route.fallback_models, st.primary_role_model) if m]
    turns, summary, st.context = await asyncio.to_thread(_turn_context)
    # 31c.2: paling banyak sekali per giliran. Incognito/side chat tidak menulis; mesin CLI mengurus konteksnya sendiri.
    if not (st.incognito or st.side_chat_mode or st.engine_id) and st.context.history_budget is not None:
        compaction_frame = await auto_compact.run(
            st.conversation, turns, sent=len(st.context.recent_history), summary=summary, models=models,
            save_fn=save_conversation_summary, generate_fn=deps.generate_summary_text,
        )
        if compaction_frame:
            yield _sse(compaction_frame)
            turns, summary, st.context = await asyncio.to_thread(_turn_context)
    st.history = turns
    st.telemetry.record_context(st.context)

    st.stages = ["routing", "context"]
    st.calc_flow: dict = {}  # Calc v2: ringkasan tool/pemulihan untuk telemetri

    # Ingatan file: daftar file tersimpan percakapan ini (bukan incognito).
    st.stored_files = (
        await asyncio.to_thread(deps.list_conversation_files, st.conversation["id"]) if not st.incognito else []
    )
    st.file_resolution = deps.prepare_file_turn(st.file_context, st.message)
    st.file_info = (
        {
            "count": len(st.file_refs),
            "resolution": st.file_resolution.status,
            "question": st.file_resolution.question,
        }
        if st.file_resolution is not None
        else None
    )
    # Memori akun: True hanya bila blok preferensi benar-benar disuntikkan ke prompt jawaban ini.
    st.account_preferences_text = "" if st.incognito else await asyncio.to_thread(deps.preferences_block_for)
    if st.account_length and response_profile.resolve_answer_style(account_length=st.account_length) != st.style_setting:
        st.account_preferences_text = drop_answer_length(st.account_preferences_text)  # ditimpa Bot/Team
    recent_text = " ".join(str((turn or {}).get("text") or (turn or {}).get("content") or "") for turn in list(st.history or [])[-2:])
    st.caps = await asyncio.to_thread(deps.capabilities.gather, st.message, not st.incognito, recent_text, bot_policy=st.policy, models=models)
    cur_ctx = run_context.current()
    if (st.effective_conv_id and cur_ctx.conversation_id != st.effective_conv_id) or cur_ctx.is_side_chat != st.side_chat_mode or cur_ctx.side_chat_id != st.side_chat_id:
        run_context.set_current(dataclasses.replace(cur_ctx, conversation_id=st.effective_conv_id or cur_ctx.conversation_id, side_chat_id=st.side_chat_id, is_side_chat=st.side_chat_mode))
    st.plan_active = bool(st.effective_conv_id) and plan_mode.is_active(st.effective_conv_id)
    st.memory_used = bool(st.account_preferences_text.strip())
    st.rules_applied = bool(st.caps.local_tools)
    st.terse_text = "" if st.incognito or st.answer_style != "short" else await asyncio.to_thread(terse_style.block_for_turn, st.message)
    await asyncio.to_thread(style_stats.note_turn, terse_text=st.terse_text, rules_applied=st.rules_applied)  # 25.7: level gaya untuk usage_call_style
    try:
        st.bot_prompt_ctx = await asyncio.to_thread(
            bot_memory.load_prompt_context,
            team_id=st.policy.team_id if st.policy is not None else None,
            bot_id=st.policy.bot_id if st.policy is not None else None,
            incognito=st.incognito,
        )
    except ValueError as exc:
        raise HTTPException(status_code=403, detail={"code": "bot_memory_forbidden", "message": str(exc)}) from None
