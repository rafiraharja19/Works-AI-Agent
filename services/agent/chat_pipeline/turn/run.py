"""Jalankan: mesin CLI, gambar, klarifikasi berkas, atau loop agentic, sampai teks jawaban lengkap (31e.5)."""

import asyncio
import logging
import bot_policy as bot_policy_mod
import calc_tool
import functools
import goal as goals
import run_context
import side_chat
import steer_inbox
import work_mode
from artifact_tools import enabled as artifact_tools_enabled, tool_for as render_tool_for
from capability_repair import enabled as capability_repair_enabled, report as capability_repair_report, timeout_seconds as capability_repair_timeout, repair as run_capability_repair
from chat_pipeline.finalize import ResponseFinalizer
from chat_pipeline.helpers import WEB_SEARCH_TOOL_NAMES, _dedupe_by_key
from chat_pipeline.sse import _sse
from chat_pipeline.turn import compose
from chat_pipeline.turn.state import TurnDeps, TurnState
from contextlib import aclosing
from conversation_status import STATUS_AWAITING_INPUT
from conversations import advance_active_leaf, insert_message
from fastapi import HTTPException
from gemini_client import ImageGenerationError
from prompt_modules import render_tool_kinds
from quality_gate import GateDecision
from response_outline import enabled as outline_enabled, validate_outline
from response_telemetry import MAX_MODEL_SWITCHES
from rollout import COHORT_LEGACY
from schemas import ImageArtifact
from stream_runtime import aiter_in_thread
from tools_calculator import CALCULATOR_TOOL
from tools_web_search import WEB_SEARCH_TOOL
from typing import Optional
from web_search import trim_sources_for_ui

logger = logging.getLogger("chat_pipeline.stream_response")  # nama logger lama dipertahankan


async def run(st: TurnState, deps: TurnDeps):
    """Kerangka jawaban lalu satu jalur jawaban; ``st.paused`` berarti giliran berhenti di kartu."""
    st.response_outline = None
    if (outline_enabled() and st.rollout_cohort != COHORT_LEGACY and st.route.task_kind != "IMAGE_GEN" and not st.engine_id
            and not (st.file_resolution is not None and st.file_resolution.needs_clarification)):
        st.response_outline = validate_outline(getattr(st.prompt, "response_outline", None))
    if st.response_outline is not None:
        yield _sse({"type": "status", "stage": "outlining"})
        st.stages.append("outlining")
        yield _sse(st.response_outline)
    yield _sse({"type": "status", "stage": "generating"})
    st.stages.append("generating")

    st.v2 = st.protocol_version >= 2
    st.finalizer = ResponseFinalizer(
        stage_log=st.stages,
        protocol_version=st.protocol_version,
        telemetry=st.telemetry,
        grounding_prefix=[st.message, *[str(turn.get("text", "")) for turn in (st.history or []) if isinstance(turn, dict)]],
        web_search_tool_names=WEB_SEARCH_TOOL_NAMES,
        dedupe=_dedupe_by_key,
        images_private=st.incognito,
    )

    st.engine_usage = {}
    if st.engine_id:
        part = _engine
    elif st.route.task_kind == "IMAGE_GEN":
        part = _image
    elif st.file_resolution is not None and st.file_resolution.needs_clarification:
        part = _clarify
    else:
        part = _agentic
    async with aclosing(part(st, deps)) as frames:
        async for frame in frames:
            yield frame


async def _engine(st: TurnState, deps: TurnDeps):
    """Mesin CLI (37.2)."""
    async with aclosing(deps.engine_turn.stream(
        st.engine_id, st.conversation.get("engine_model"), st.conversation["id"], st.message, st.finalizer, st.engine_usage,
    )) as engine_frames:
        async for frame in engine_frames:
            yield _sse(frame)
    leftover_steer = steer_inbox.clear(st.conversation["id"])
    if leftover_steer:
        yield _sse({"type": "steer_unused", "items": leftover_steer})


async def _image(st: TurnState, deps: TurnDeps):
    """Buat atau edit gambar."""
    try:
        image_bytes = await asyncio.to_thread(deps.generate_image, st.message, telemetry=st.telemetry, **({"source_images": st.edit_sources} if st.edit_sources else {}))
    except ImageGenerationError as exc:
        logger.error(f"IMAGE GENERATION ERROR: {exc}")
        raise HTTPException(
            status_code=503,
            detail={"code": "image_generation_unavailable", "message": "Image generation is unavailable right now. Please try again in a moment."},
        ) from None
    image_upload = await asyncio.to_thread(deps.upload_ai_generated_image,
        conversation_id=st.conversation["id"],
        data=image_bytes,
    )
    # Pemanggil pengganti lama masih boleh mengembalikan URL saja.
    if isinstance(image_upload, str):
        image_url, image_storage_path = image_upload, None
    else:
        image_url, image_storage_path = image_upload
    st.artifacts_list = [ImageArtifact(
        url=image_url,
        storage_path=image_storage_path if st.conversation["id"] is not None else None,
        alt=st.message,
    )]
    st.clean_message = "Berikut hasil editnya sesuai permintaanmu." if st.edit_sources else "Berikut gambar yang aku buat sesuai permintaanmu."
    for segment_event in st.finalizer.iter_accept_text(st.clean_message):
        yield _sse(segment_event)
    for segment_event in st.finalizer.iter_accept_artifact(st.artifacts_list[0]):
        yield _sse(segment_event)
    st.stages.append("image")


async def _clarify(st: TurnState, deps: TurnDeps):
    """Satu pertanyaan saat versi berkas tidak jelas."""
    # Beberapa versi dokumen yang sama tanpa referensi eksplisit: STOP pada SATU pertanyaan, tanpa analisis spekulatif.
    st.clean_message = st.file_resolution.question
    for segment_event in st.finalizer.iter_accept_text(st.clean_message):
        yield _sse(segment_event)
    st.stages.append("file_clarification")
    st.telemetry.record_quality_gate({
        "level": "file-clarification",
        "outcome": "clarified",
        "file": {"files": len(st.file_refs), "resolution": st.file_resolution.status},
    })


async def _agentic(st: TurnState, deps: TurnDeps):
    """Loop model dan tool di belakang gerbang kualitas."""
    agentic_tools = list(st.base_tools)
    if st.calc_tool_mode:
        agentic_tools.append(calc_tool.CALC_TOOL)  # Calc v2: rumus interaktif lewat function call
    if artifact_tools_enabled() and st.prompt.response_plan is not None:
        # 21.4 (AB-03-08): semua tipe ditawarkan; regex pesan hanya mengurutkan petunjuk, bukan menjadi gerbang.
        render_tool = render_tool_for(render_tool_kinds(st.prompt.response_plan, st.message))
        if render_tool is not None:
            agentic_tools.append(render_tool)
    agentic_tools = compose.allowed_tools(st, agentic_tools)
    readonly_tools = [WEB_SEARCH_TOOL, CALCULATOR_TOOL] + ([calc_tool.CALC_TOOL] if st.calc_tool_mode else [])
    if st.policy is not None:
        readonly_tools = bot_policy_mod.filter_tool_objects(readonly_tools, st.policy)
    force_calc = st.calc_tool_mode and calc_tool.should_force(st.message, st.route)

    def _main_stream(extra_system: str = "", only_readonly_tools: bool = False):
        return deps.generate_agentic_stream(
            contents=st.prompt.contents,
            model=st.route.model,
            system_instruction=(
                f"{st.prompt.system_instruction}\n\n{extra_system}" if extra_system else st.prompt.system_instruction
            ),
            # Repair tidak pernah memakai tool berefek samping (pengingat/ruang/berkas/tanya user).
            tools=readonly_tools if only_readonly_tools else agentic_tools,
            tool_dispatcher=deps._make_agentic_dispatcher(st.message, st.route.task_risk, st.calc_session),
            file_refs=st.file_refs,
            telemetry=st.telemetry,
            max_output_tokens=st.route.max_output_tokens,
            fallback_model=st.route.fallback_model,
            fallback_models=st.route.fallback_models,
            primary_role_model=st.primary_role_model,
            transient_retries=1 if st.route.routing_mode != "legacy" else 0,
            patient_window_seconds=deps.PATIENT_RETRY_WINDOW_SECONDS,
            # Calc v2: soal berangka wajib mendefinisikan rumus dulu (uji live: model kecil sering mengabaikan tool opsional).
            force_first_tool=calc_tool.CALC_TOOL_NAME if (force_calc and not only_readonly_tools) else None,
            checkpoint_sink=st.checkpoint_sink,
        )

    gate = GateDecision(st.route.gate_level, tuple(st.route.gate_reasons))
    retry_pending = False
    async with aclosing(aiter_in_thread(lambda: deps.gated_agentic_stream(
        start=_main_stream,
        repair=lambda extra: _main_stream(extra, True),
        gate=gate,
        task_class=st.route.task_class,
        risk=st.route.task_risk,
        calculation=st.route.needs_calculation,
        plan=getattr(st.prompt, "response_plan", None),
        currentness=st.route.currentness,
        web_expected=deps.web_search_configured(),
        file_info=st.file_info,
    ))) as agentic_items:
        async for item in agentic_items:
            if isinstance(item, tuple) and item[0] == "__retry_wait__":
                # Gemini sibuk (mis. 503): beri tahu klien lalu tunggu TANPA memblokir event loop; stream dilanjutkan
                # dan generator mengulang panggilan model. Pengguna hanya melihat penghitung waktu berjalan.
                retry_pending = True
                yield _sse({"type": "status", "stage": "retrying", "attempt": item[2]})
                await asyncio.sleep(item[1])
                continue

            if retry_pending:
                retry_pending = False
                yield _sse({"type": "status", "stage": "generating"})

            if isinstance(item, tuple) and item[0] == "__gate__":
                st.telemetry.record_quality_gate(item[1])
                continue

            if isinstance(item, tuple) and item[0] == "__repair_start__":
                # Repair memakai sesi pencarian baru dengan penomoran [n] sendiri: buang sumber pass pertama
                # agar nomor sitasi jawaban final cocok dengan panel sumber.
                st.finalizer.collected_web_sources.clear()
                st.finalizer.collected_images.clear()
                continue

            if isinstance(item, tuple) and item[0] == "__evidence_revert__":
                # Pass aman-terbatas gagal dan gate kembali ke jawaban repair sebelumnya: panel sumber SSE
                # (dibuang saat "__repair_start__" pass ketiga) harus disamakan lagi dengan bukti jawaban itu,
                # jika tidak nomor sitasi [n] pada jawaban final tidak akan cocok dengan panel sumber yang tampil.
                st.finalizer.collected_web_sources.clear()
                st.finalizer.collected_web_sources.extend(trim_sources_for_ui(item[1]))
                continue

            if isinstance(item, tuple) and item[0] == "__paused__":
                async with aclosing(_pause(st, deps, item)) as frames:
                    async for frame in frames:
                        yield frame
                st.paused = True
                return

            if isinstance(item, tuple) and item[0] == "__steer__":
                item = (item[0], item[1], item[2], await _save_steer(st, deps, item[2]))

            for event in st.finalizer.iter_accept_item(item):
                yield _sse(event)
            if isinstance(item, tuple) and item[0] == "__tool_call__" and item[1] in WEB_SEARCH_TOOL_NAMES:
                st.stages.append("tool_web_search")
            if isinstance(item, tuple) and item[0] == "__tool_result__" and isinstance(item[2], dict) and item[2].get("auto_source") and "auto_run" not in st.stages:
                st.stages.append("auto_run")  # 18.8: tercatat di ringkasan tahap pesan
            if st.finalizer.halted:
                st.telemetry.mark_application_stop()
                break

    if not st.side_chat_mode:
        leftover_steer = steer_inbox.clear(st.conversation["id"])
        if leftover_steer:
            yield _sse({"type": "steer_unused", "items": leftover_steer})  # 14c-6: giliran selesai sebelum disisipkan; klien mengirimnya sebagai pesan biasa

    # Phase 290: sisa buffer diagram ASCII dikeluarkan sebelum cek kesesuaian dan finalisasi.
    for segment_event in st.finalizer.iter_end_text():
        yield _sse(segment_event)

    async with aclosing(_checks(st, deps)) as frames:
        async for frame in frames:
            yield frame


async def _pause(st: TurnState, deps: TurnDeps, item: tuple):
    """Simpan keadaan giliran dan kirim kartu; giliran berhenti di sini."""
    _, paused_tool_name, paused_args, resumable_state = item
    resumable_state["partial_text"] = st.finalizer.accumulated[:20000]  # 14b.B4e: teks sebelum jeda hidup hanya di sini; resume menggabungkannya ke pesan akhir
    resumable_state["tool_activity"] = st.finalizer.activity.items[:100]
    resumable_state["quality_gate"] = {
        "level": st.route.gate_level,
        "reasons": list(st.route.gate_reasons),
        "task_class": st.route.task_class,
        "risk": st.route.task_risk,
        "calculation": st.route.needs_calculation,
        "currentness": st.route.currentness,
        "web_expected": deps.web_search_configured(),
        "file_info": st.file_info,
    }
    response_plan = getattr(st.prompt, "response_plan", None)
    resumable_state["calc_tool_mode"] = bool(st.calc_tool_mode)  # resume menawarkan tool yang sama dengan giliran asal (21.7-10, AB-02-02)
    if st.response_outline is not None:
        resumable_state["response_outline"] = st.response_outline
    if response_plan is not None:
        # Resume tidak merekonstruksi planner; simpan hanya kontrak yang dipakai cek Phase 288.
        resumable_state["plan_summary"] = {
            "response_intent": response_plan.response_intent,
            "visual_aid": response_plan.visual_aid,
            "code_example": response_plan.code_example,
            "artifact_hint": tuple(response_plan.artifact_hint),
            "length_profile": response_plan.length_profile,
            "clarify_policy": "never",
            # AB-03-12: gerbang kualitas di resume butuh batas eksplisit dan cek penyelesaian (mis. dosis, kutipan harga).
            "explicit_limits": dict(response_plan.explicit_limits) if isinstance(getattr(response_plan, "explicit_limits", None), dict) else None,
            "completion_checks": list(getattr(response_plan, "completion_checks", ()) or ()),
        }
    if st.side_chat_mode:
        resumable_state["side_chat_mode"] = True
        if st.side_chat_id:
            resumable_state["side_chat_id"] = st.side_chat_id
        if st.message:
            resumable_state["side_user_message"] = st.message[:side_chat.MAX_TURN_CHARS]
        resumable_state["work_mode"] = run_context.current().work_mode or work_mode.get(st.effective_conv_id)
    elif deps.tree_mode_enabled() and st.tree_parent_id:
        resumable_state["tree_parent_id"] = st.tree_parent_id
        resumable_state["tree_expected_leaf_id"] = st.tree_expected_leaf_id
    for segment_event in st.finalizer.iter_end_text():
        yield _sse(segment_event)
    if st.v2:
        # Tutup semua segmen sebelum jeda; resume nanti menegosiasikan versinya sendiri.
        for segment_event in st.finalizer.streamer.finish():
            yield _sse(segment_event)
    for event in st.finalizer.close_diagram():
        yield _sse(event)
    earlier_artifacts = st.finalizer.serialized_artifacts()
    if earlier_artifacts:
        resumable_state["earlier_artifacts"] = earlier_artifacts
    if st.finalizer.model_switches:
        resumable_state["model_switches"] = list(st.finalizer.model_switches[:MAX_MODEL_SWITCHES])
    pending_id = await asyncio.to_thread(deps.save_pending_tool_call,
        # Stage diagram live is closed before the pause card is emitted.
        conversation_id=st.conversation["id"],
        tool_name=paused_tool_name,
        state=resumable_state,
        questions=paused_args.get("questions"),  # kartu persetujuan tool tidak ada di state; tanpa ini tak bisa dipulihkan (Telegram, muat ulang)
        **({"side_chat_id": st.side_chat_id} if st.side_chat_id is not None else {}),
    )
    st.telemetry.mark_paused()
    await asyncio.to_thread(deps.set_ai_status, st.status_conversation_id, STATUS_AWAITING_INPUT)
    if st.status_conversation_id:
        await asyncio.to_thread(goals.mark_waiting, st.status_conversation_id)  # 15.5-b: tujuan tidak dilanjutkan otomatis sebelum dijawab
    st.status_settled = True
    yield _sse({
        "type": "ask_user_question",
        "pending_id": pending_id,
        "conversation_id": st.conversation["id"],
        **({"side_chat_id": st.side_chat_id} if st.side_chat_id else {}),
        "questions": paused_args.get("questions", []),
    })


async def _save_steer(st: TurnState, deps: TurnDeps, note: str) -> Optional[str]:
    """Simpan catatan steer sebagai pesan user; mengembalikan id-nya atau None."""
    # 14c-6: catatan sudah disisipkan ke model. Simpan sebagai pesan user bertanda steer (riwayat giliran berikut),
    # tampilannya lewat item aktivitas di posisi ini. Incognito/side chat tidak menyentuh messages induk.
    steer_message_id = None
    if not st.incognito and not st.side_chat_mode:
        try:
            steer_row = await asyncio.to_thread(insert_message,
                conversation_id=st.conversation["id"], role="user", content=note, stages=["steer"],
                parent_id=st.tree_parent_id if deps.tree_mode_enabled() else None, origin=st.turn_origin,
            )
            steer_message_id = steer_row["id"]
            if deps.tree_mode_enabled():
                await asyncio.to_thread(advance_active_leaf, st.conversation["id"], st.tree_expected_leaf_id, steer_message_id)
                st.tree_parent_id = steer_message_id
                st.tree_expected_leaf_id = steer_message_id
        except Exception as exc:  # noqa: BLE001 - catatan sudah dipakai model; gagal simpan tidak menghentikan giliran
            logger.warning("pesan steer tidak tersimpan: %s", type(exc).__name__)
    return steer_message_id


async def _checks(st: TurnState, deps: TurnDeps):
    """Rumus interaktif dan kemampuan wajib, sekali, sebelum finalisasi."""
    # Calc v2: tempelkan model rumus yang valid di akhir jawaban. Model tidak memanggil tool tetapi memakai token
    # -> satu pemulihan senyap (LLM kecil menyusun model dari jawaban); gagal = jawaban tetap terbaca tanpa interaktivitas.
    if st.calc_session is not None and not st.finalizer.halted:
        final_calc_model = st.calc_session.model
        if calc_tool.needs_repair(st.finalizer.accumulated, st.calc_session):
            yield _sse({"type": "status", "stage": "expanding"})
            try:
                repaired_model = await asyncio.wait_for(
                    asyncio.to_thread(
                        functools.partial(
                            calc_tool.repair_model, st.message, st.finalizer.accumulated, base_model=st.calc_session.model
                        )
                    ),
                    timeout=calc_tool.REPAIR_TIMEOUT_SECONDS,
                )
            except Exception as exc:
                logger.warning(f"calc repair dilewati: {type(exc).__name__}")
                repaired_model = None
            # Model tool yang sudah valid tetap dipakai bila perbaikan gagal (token yang tak terjangkau memakai teks cadangan).
            final_calc_model = repaired_model or final_calc_model
            st.calc_flow["repaired"] = repaired_model is not None
        if final_calc_model is not None:
            final_calc_model = calc_tool.with_aliases(final_calc_model, st.finalizer.accumulated)
            st.calc_flow["aliases"] = len(final_calc_model.get("aliases", {}))
        closing = calc_tool.closing_text(final_calc_model, st.finalizer.accumulated) if final_calc_model is not None else ""
        if closing:
            st.calc_flow["card_appended"] = not calc_tool.tokens_in(st.finalizer.accumulated)[0]
            for segment_event in st.finalizer.iter_accept_text(closing):
                yield _sse(segment_event)
            for segment_event in st.finalizer.iter_end_text():
                yield _sse(segment_event)
        st.calc_flow.update({"tool_calls": st.calc_session.calls, "tool_errors": st.calc_session.errors[:3]})

    # Phase 288: cek kesesuaian jawaban dengan rencana; tambal kapabilitas wajib yang hilang SEKALI, sebelum finalisasi.
    halted = st.finalizer.halted
    if st.prompt.response_plan is not None and getattr(st.prompt.response_plan, "depth_policy", "") == "rich" and not halted:
        gaps = st.finalizer.conformance_gaps(st.prompt.response_plan)
        repair_result = None
        repair_on = capability_repair_enabled()
        if gaps and repair_on:
            yield _sse({"type": "status", "stage": "expanding"})
            try:
                repair_result = await asyncio.wait_for(
                    asyncio.to_thread(
                        run_capability_repair, st.message, st.finalizer.accumulated, gaps,
                        model=st.route.model, existing_artifacts=len(st.finalizer.repair_tool_types),
                    ),
                    timeout=capability_repair_timeout(),
                )
            except Exception as exc:
                logger.warning(f"perbaikan kapabilitas dilewati: {type(exc).__name__}")
            if repair_result is not None:
                if repair_result.text:
                    addition = chr(10) * 2 + repair_result.text
                    for segment_event in st.finalizer.iter_accept_text(addition):
                        yield _sse(segment_event)
                for payload in repair_result.artifacts:
                    for segment_event in st.finalizer.iter_accept_artifact(payload, tool_artifact=True):
                        yield _sse(segment_event)
        st.telemetry.record_capability_repair(capability_repair_report(gaps, repair_result, enabled_flag=repair_on))
