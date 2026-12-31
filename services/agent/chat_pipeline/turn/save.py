"""Simpan: pesan pengguna sebelum model dipanggil, lalu jawaban dan bingkai terminal (31e.5)."""

import logging
import asyncio
import calc_model
import file_uri_tokens
import goal as goals
import memory_extract as _memory_extract
import run_context
import side_chat
from app_logging import _log_exception_frames
from chat_pipeline.finalize import persist_response, terminal_frame
from chat_pipeline.sse import _sse
from chat_pipeline.turn.state import TurnDeps, TurnState
from conversation_status import STATUS_IDLE
from conversations import save_conversation_summary, unarchive_conversation
from secret_redaction import redact_secrets
from store import db, engine_sessions

logger = logging.getLogger("chat_pipeline.stream_response")  # nama logger lama dipertahankan


async def user_message(st: TurnState, deps: TurnDeps):
    """Pesan pengguna, lampiran, dan preferensi eksplisit."""
    st.turn_origin = run_context.current_origin()  # AB-07-01: isi webhook/email/jadwal tidak menjadi preferensi, memori, atau skill pemilik
    st.owner_turn = st.turn_origin == run_context.ORIGIN_OWNER
    tree_turn_is_active = True
    if not st.incognito and st.side_chat_mode and not st.skip_user_persist:
        # Side chat non-incognito (D-1/D-9): 0 baris ke tabel messages induk; pesan user masuk side_chats.messages (server penulis tunggal) + auto_save memori.
        if st.side_chat_id and st.message:
            await asyncio.to_thread(side_chat.append_message, st.conversation["id"], st.side_chat_id, {"role": "user", "content": st.message})
        if st.owner_turn and deps.account_memory_enabled():
            try:
                saved_preferences = await asyncio.to_thread(
                    lambda: deps.AccountMemory().auto_save(st.message, st.conversation["id"], None)
                )
                for saved in saved_preferences:
                    yield _sse(saved.as_event())
            except Exception as exc:
                logger.warning(f"simpan otomatis side chat dilewati: {type(exc).__name__}")
    elif not st.incognito and not st.skip_user_persist:
        # Simpan lampiran (<= batas simpan, dalam kuota) SEBELUM berkas sementara dibersihkan.
        # Kegagalan penyimpanan tidak pernah menggagalkan chat (lihat chat_files.py).
        stored_attachments = None
        if st.upload_candidates:
            try:
                stored_attachments = await asyncio.to_thread(deps.store_chat_files,
                    conversation_id=st.conversation["id"],
                    candidates=st.upload_candidates,
                    on_stored=lambda entry, data: deps.schedule_digest(
                        entry["file_id"], entry["name"], entry["mime_type"], data
                    ),
                )
            except Exception as exc:
                logger.warning(f"penyimpanan lampiran dilewati: {type(exc).__name__}")
        st.user_message = await asyncio.to_thread(deps.insert_message,
            conversation_id=st.conversation["id"],
            role="user",
            content=st.message,
            attachments=stored_attachments,
            parent_id=st.tree_parent_id if deps.tree_mode_enabled() else None,
            origin=st.turn_origin,
            # 38.1b/38.2o: hanya nama, supaya chip bisa ditampilkan lagi dan ulang jawaban memuat pilihan yang sama.
            **({"usage": {"context_log": log}} if (log := {
                kind: [item["name"] for item in items]
                for kind, items in (("skills", st.chosen_skills), ("plugins", st.chosen_plugins)) if items
            }) else {}),
        )
        if deps.tree_mode_enabled():
            tree_turn_is_active = await asyncio.to_thread(
                deps.advance_active_leaf, st.conversation["id"], st.tree_expected_leaf_id, st.user_message["id"]
            )
            st.tree_parent_id = st.user_message["id"]
            st.tree_expected_leaf_id = st.user_message["id"]
        if run_context.current().task_id:  # konteks bawaan bersama (tanpa task_id) tidak boleh dikotori
            run_context.current().outcome[run_context.TURN_MESSAGE_KEY] = st.user_message["id"]
        await asyncio.to_thread(goals.anchor_turn, st.conversation["id"], st.user_message["id"])
        await asyncio.to_thread(goals.drop_choices, st.conversation["id"])
        if st.conversation.get("archived"):
            # Phase 284 M5: mengirim pesan memulihkan percakapan terarsip (best-effort, tidak menggagalkan chat).
            try:
                await asyncio.to_thread(unarchive_conversation, st.conversation["id"])
            except Exception as exc:
                logger.warning(f"pemulihan arsip dilewati: {type(exc).__name__}")
        if stored_attachments:
            await asyncio.to_thread(deps.link_files_to_message, stored_attachments, st.user_message["id"])
            # Beri tahu klien id file tersimpan supaya tile di bubble langsung bisa dibuka.
            yield _sse({"type": "attachments", "items": stored_attachments})

        # Phase 9: simpan otomatis HANYA preferensi eksplisit-stabil; klien menampilkan notifikasi + Undo.
        if st.owner_turn and deps.account_memory_enabled() and (not deps.tree_mode_enabled() or tree_turn_is_active):
            try:
                saved_preferences = await asyncio.to_thread(
                    lambda: deps.AccountMemory().auto_save(
                        st.message, st.conversation["id"], st.user_message["id"]
                    )
                )
                for saved in saved_preferences:
                    yield _sse(saved.as_event())
            except Exception as exc:
                logger.warning(f"simpan otomatis dilewati: {type(exc).__name__}")


async def answer(st: TurnState, deps: TurnDeps):
    """Finalisasi, simpan jawaban, status IDLE, bingkai terminal."""
    if st.route.task_kind != "IMAGE_GEN":
        for segment_event in st.finalizer.iter_empty_notice():
            yield _sse(segment_event)
    final_events, finalized = st.finalizer.finalize(allow_action_artifact=st.route.task_kind != "IMAGE_GEN" and not st.side_chat_mode and not st.engine_id)
    for segment_event in final_events:
        yield _sse(segment_event)
    st.clean_message = finalized.content
    st.telemetry.record_calc_model({**calc_model.analyze(st.clean_message), **st.calc_flow})
    st.artifacts_list = finalized.artifacts
    persist_segments = finalized.segments
    web_sources = finalized.web_sources
    images = finalized.images
    if st.artifacts_list:
        st.stages.append("artifact")

    sources = None  # Panel Sumber agenda kelas dihapus bersama rag.py; kunci SSE/DB dipertahankan
    yield _sse({"type": "status", "stage": "saving"})
    st.stages.append("saving")

    st.assistant_message_id = None
    assistant_created_at = None
    st.save_failed = False
    turn_usage = deps._message_usage(st.telemetry, st.route.model)  # R4a: angka yang sama dipersist dan dikirim di frame penutup
    actual_model = turn_usage.pop("actual_model", None) or st.route.model
    if st.engine_id:
        turn_usage.update(st.engine_usage, cost_usd=None)  # langganan CLI: biaya tidak diketahui Works

    # Konten (teks + artifact) sudah sukses dikirim ke klien di atas.
    # Kegagalan menyimpan ke database di titik ini TIDAK BOLEH ditampilkan
    # sebagai kegagalan generation -- klien sudah lanjut merender jawaban.
    # Kita tetap kirim frame "done" supaya UI tidak menampilkan error palsu,
    # tapi traceback lengkap dicatat supaya masalah penyimpanan tetap
    # kelihatan di log server untuk didiagnosis.
    if not st.incognito and st.side_chat_mode:
        try:
            if st.side_chat_id and (st.clean_message.strip() or st.finalizer.activity.items):
                await asyncio.to_thread(
                    side_chat.append_message,
                    st.conversation["id"],
                    st.side_chat_id,
                    {
                        "role": "assistant",
                        "content": st.clean_message or "(done)",
                        "tool_activity": st.finalizer.activity.items or None,
                        "artifacts": [item.model_dump() for item in st.artifacts_list] if st.artifacts_list else None,
                        "web_sources": web_sources,
                        "model": actual_model,
                        "final_status": "completed",
                    },
                )
            assistant_created_at = db.now_iso()
        except Exception:
            st.save_failed = True
            logger.error(f"SIDE-CHAT SAVE ERROR (conversation_id={st.conversation['id']}, side_chat_id={st.side_chat_id}):")
            _log_exception_frames()
    elif not st.incognito:
        try:
            assistant_message = await persist_response(deps.insert_message,
                conversation_id=st.conversation["id"],
                role="assistant",
                content=st.clean_message,
                model=actual_model,
                route=st.route.intent,
                stages=st.stages,
                artifacts=[item.model_dump() for item in st.artifacts_list] if st.artifacts_list else None,
                sources=sources,
                web_sources=web_sources,
                images=images,
                segments=persist_segments,
                response_protocol_version=2 if st.v2 else None,
                parent_id=st.tree_parent_id if deps.tree_mode_enabled() else None,
                usage=turn_usage,
                tool_activity=st.finalizer.activity.items or None,
                reasoning=st.finalizer.reasoning or None,
                reasoning_duration_ms=st.finalizer.reasoning_duration_ms,
                reasoning_text_offset=st.finalizer.reasoning_offset,
            )
            if deps.tree_mode_enabled():
                await asyncio.to_thread(deps.advance_active_leaf, st.conversation["id"], st.tree_expected_leaf_id, assistant_message["id"])
            await asyncio.to_thread(deps.touch_conversation, st.conversation["id"])
            st.assistant_message_id = assistant_message["id"]
            assistant_created_at = assistant_message.get("created_at")
            if st.engine_id:
                await asyncio.to_thread(engine_sessions.mark_seen, st.conversation["id"], st.engine_id, st.assistant_message_id)
            deps.schedule_summary_refresh(
                st.conversation,
                fetch_fn=lambda cid, limit: deps.get_recent_messages(conversation_id=cid, limit=limit),
                save_fn=save_conversation_summary,
                generate_fn=deps.generate_summary_text,
                redact=redact_secrets,
                history_budget=st.context.history_budget,  # jendela sama dengan yang dikirim: tidak ada pesan jatuh di celah
                flush_fn=(lambda pending: len(_memory_extract.extract_from_turns(pending, conversation_id=st.conversation["id"]))) if _memory_extract.enabled() else None,
            )
        except Exception:
            st.save_failed = True
            logger.error(f"CHAT-STREAM SAVE ERROR (conversation_id={st.conversation['id']}):")
            _log_exception_frames()

    # Jawaban sudah final: idle + belum dibaca. Ditulis SEBELUM frame done (dan chip/judul yang bisa lambat).
    await asyncio.to_thread(deps.set_ai_status, st.status_conversation_id, STATUS_IDLE, unread=not st.save_failed)
    st.status_settled = True

    yield _sse(terminal_frame(st.protocol_version, {
        "segments": persist_segments,
        "artifacts": [item.model_dump(mode="json") for item in st.artifacts_list] if st.v2 and st.artifacts_list else None,
        "conversation_id": st.conversation["id"],
        **({"side_chat_id": st.side_chat_id} if st.side_chat_id else {}),
        "message_id": st.assistant_message_id,
        "created_at": assistant_created_at,
        "model": actual_model,
        "route": st.route.intent,
        "memory_used": st.memory_used,
        "sources": sources,
        "web_sources": web_sources,
        "images": images,
        "message": st.clean_message,
        "file_uris": [file_uri_tokens.sign(getattr(ref, "uri", None)) for ref in st.file_refs if not str(getattr(ref, "uri", "")).startswith("local://")] if st.file_refs else [],  # rujukan lokal (tanpa Gemini) tidak bisa dipakai ulang
        "save_failed": st.save_failed,
        **({"duration_ms": turn_usage["duration_ms"]} if turn_usage.get("duration_ms") is not None else {}),  # R4a: durasi giliran dari backend (jumlah durasi percobaan provider), sama dengan messages.duration_ms; tanpa kunci bila provider tidak melaporkan
        **{key: turn_usage[key] for key in ("input_tokens", "output_tokens", "cost_usd") if turn_usage.get(key) is not None},  # L5.1: token dan biaya giliran untuk tooltip usage; tanpa kunci bila tidak dilaporkan (cost_usd NULL = model belum diberi harga)
    }, include_v1_protocol_fields=True))
    st.telemetry.mark_final(st.clean_message)
