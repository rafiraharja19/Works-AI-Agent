"""31e.5: alur chat yang dipecah harus berperilaku persis seperti rekaman kode lama.

Yang direkam per skenario: frame SSE ke layar (urutan dan isi), baris database yang berubah (pesan, kartu jeda, tujuan,
catatan pemakaian, dst.), permintaan ke model (prompt, tool), perubahan status, pekerjaan latar yang dijadwalkan, dan
telemetri. Model palsu dipasang di ``gemini_client._adapter``, jadi loop tool, gerbang, dan model cadangan berjalan asli.
Rekaman diambil di proses terpisah dengan folder data baru.

Rekam (hanya sekali, pada kode lama): python test_chat_turn_recording.py --record
Tambah kasus tanpa mengubah yang lama (juga hanya pada kode lama): python test_chat_turn_recording.py --record-new
Jangan pernah merekam ulang untuk menutupi perbedaan.
"""

from __future__ import annotations

import difflib
import gzip
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
RECORDING = HERE / "evaluation" / "turn_recording_31e5.json.gz"


# ------------------------------------------------------------------ proses perekam

def _collect() -> dict:
    """Jalankan semua skenario. Hanya boleh dipanggil di proses anak dengan lingkungan `_child_env`."""
    import asyncio
    import hashlib
    import socket
    import threading
    from contextlib import ExitStack
    from dataclasses import replace
    from datetime import datetime
    from types import SimpleNamespace
    from unittest import mock

    real_connect = socket.socket.connect

    def connect(self, address):  # proxy mati di Windows lambat ditolak; tolak seketika
        if isinstance(address, tuple) and len(address) > 1 and address[1] == 9:
            raise ConnectionRefusedError("jaringan dimatikan untuk rekaman")
        return real_connect(self, address)

    socket.socket.connect = connect

    import secret_store
    secret_store.set_backend(secret_store.MemoryBackend())  # proses anak tidak menyentuh Credential Manager

    import conversations
    import environment_info
    import gemini_client
    import goal
    import key_pool
    import learning_turn
    import model_health
    import prompt_builder
    import provider_router
    import response_telemetry
    import run_context
    import side_chat
    import steer_inbox
    import mcp_manager
    import tools_connect
    import tools_secret
    from chat_pipeline import resume_response, stream_response
    from fastapi import HTTPException
    from cli_engine.events import EngineEvent
    from cli_engine.session_manager import sessions
    from providers.base import Delta, GenerateResult, ProviderAdapter
    from providers.errors import ProviderError
    from schemas import AskUserQuestionResponseRequest, FileContext, RouteResult
    from store import app_settings, bot_teams, bots, chat_data, db
    from test_support_patching import patch_main

    data_dir = os.environ["WORKS_DATA_DIR"]
    work = Path(data_dir) / "kerja"
    work.mkdir(parents=True, exist_ok=True)

    class FixedDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 1, 15, 9, 30, 0, tzinfo=tz)

    # ---------------------------------------------------------- model palsu
    script: list = []
    events: list = []  # permintaan model, status, pekerjaan latar, telemetri (urut kejadian)

    def delta(text: str = "", parts: list | None = None) -> Delta:
        usage = SimpleNamespace(prompt_token_count=10, candidates_token_count=5, total_token_count=15, thoughts_token_count=None,
                                cached_content_token_count=None, tool_use_prompt_token_count=None)
        return Delta(text=text, parts=parts if parts is not None else [{"type": "text", "text": text}],
                     raw=SimpleNamespace(usage_metadata=usage, model_version="model-uji", candidates=[SimpleNamespace(finish_reason="STOP")]))

    def call(name: str, args: dict, call_id: str = "c1") -> Delta:
        return delta("", [{"type": "tool_call", "id": call_id, "name": name, "args": args}])

    def asking(call_id: str = "c1") -> Delta:
        return call("ask_user_question", {"questions": [{"question": "Pilih yang mana?", "header": "Pilihan", "multiSelect": False, "options": [{"label": "A", "description": "satu"}, {"label": "B", "description": "dua"}]}]}, call_id)

    def tool_names(tools) -> list:
        return [d.name for tool in tools or [] for d in getattr(tool, "function_declarations", None) or [tool]]

    class Adapter(ProviderAdapter):
        def stream(self, request):
            events.append({"model": request.model, "system": request.system_instruction, "messages": request.messages,
                           "tools": tool_names(request.tools), "mode": request.tool_mode, "max": request.max_output_tokens})
            behavior = script.pop(0) if script else [delta("Jawaban.")]
            if isinstance(behavior, BaseException):
                raise behavior
            for item in behavior() if callable(behavior) else behavior:
                if isinstance(item, BaseException):
                    raise item
                yield item

        def generate(self, request):
            events.append({"generate": request.model, "system": request.system_instruction, "messages": request.messages})
            text = "Keputusan: tidak ada.\nFakta: obrolan uji.\nBelum diketahui: tidak ada.\nReferensi: turn 1."
            return GenerateResult(text=text)

        def embed(self, model, texts, dimensions):
            return [[0.0] * dimensions for _ in texts]

    adapter = Adapter()

    # ---------------------------------------------------------- pencatat efek samping
    real_status = stream_response.set_ai_status

    def status(conversation_id, value, **kwargs):
        events.append({"status": value, "conversation": conversation_id, **kwargs})
        return real_status(conversation_id, value, **kwargs)

    def scheduled(*args, **kwargs):
        events.append({"learning": [args, kwargs]})
        return None

    async def no_frame(*_args):
        return None

    def emit(self):
        if not self._emitted:
            self._emitted = True
            events.append({"telemetry": self.to_payload()})

    patches = [
        mock.patch.object(gemini_client, "_adapter", lambda *_a: adapter),
        mock.patch.object(gemini_client, "generate_image", lambda *_a, **_k: b"png"),
        mock.patch.object(prompt_builder, "datetime", FixedDatetime),
        mock.patch.object(environment_info, "system_name", lambda: "Windows 11"),
        mock.patch.object(environment_info, "folders", lambda: {"Desktop": "C:/Users/uji/Desktop"}),
        mock.patch.object(learning_turn, "schedule", scheduled),
        mock.patch.object(learning_turn, "update_frame", no_frame),
        mock.patch.object(goal, "judge_after_turn", lambda *a: events.append({"judge": a})),
        mock.patch.object(response_telemetry.ResponseTelemetry, "emit", emit),
        patch_main("set_ai_status", status),
        patch_main("generate_image", lambda *_a, **_k: b"png"),
        patch_main("upload_ai_generated_image", lambda **_k: ("/api/files/gambar.png", "gambar.png")),
        patch_main("schedule_digest", lambda *a: events.append({"digest": a[:3]})),
        patch_main("schedule_summary_refresh", lambda conversation, **k: events.append(
            {"summary_refresh": conversation["id"], "budget": k.get("history_budget")})),
        patch_main("PATIENT_RETRY_WINDOW_SECONDS", 0.0),
    ]

    # ---------------------------------------------------------- database
    def tables() -> list:
        return [r["name"] for r in db.rows("SELECT name, sql FROM sqlite_master WHERE type = 'table' ORDER BY name")
                if "VIRTUAL" not in str(r["sql"]) and not re.search(r"_(data|idx|content|docsize|config|chunks|rowids|info)$|_vector_chunks", r["name"])
                and not r["name"].startswith("sqlite_")]

    def snapshot() -> dict:
        # sidik jari kunci utama = pembukuan secret_store, bukan perilaku giliran chat
        return {name: [json.dumps(row, ensure_ascii=False, default=str, sort_keys=True) for row in db.rows(f'SELECT * FROM "{name}"')
                       if not (name == "app_settings" and row["key"] == secret_store.FINGERPRINT_SETTING)]
                for name in tables()}

    # ---------------------------------------------------------- normalisasi
    timing = re.compile(r"(_ms|_at|_seconds|latency|elapsed|duration)$|^(at|ts|day|date|time|started|ended|request_id|seed)$")

    def clean(value, ids: dict):
        if isinstance(value, dict):
            return {str(k): "<acak>" if k == "ciphertext" else ("<n>" if timing.search(str(k)) and isinstance(v, (int, float, str)) and not isinstance(v, bool) else clean(v, ids))
                    for k, v in value.items()}
        if isinstance(value, (list, tuple)):
            return [clean(v, ids) for v in value]
        if value is None or isinstance(value, (bool, int, float)):
            return value
        if not isinstance(value, str):
            value = str(value)
        if value[:1] in "{[":
            try:
                return {"<json>": clean(json.loads(value), ids)}
            except ValueError:
                pass
        for raw, mark in ((data_dir, "<DATA>"), (str(HERE), "<AGENT>")):
            for variant in (raw.replace("\\", "\\\\"), raw, raw.replace("\\", "/")):
                value = re.sub(re.escape(variant), mark, value, flags=re.IGNORECASE)  # izin menampilkan path huruf kecil
        value = re.sub(r"\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?", "<ts>", value)
        return re.sub(r"(?<![0-9a-zA-Z])(?:[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}|[0-9a-f]{32}|[0-9a-f]{16}|[0-9a-f]{12})(?![0-9a-zA-Z])",
                      lambda m: ids.setdefault(m.group(0), f"<id{len(ids) + 1}>"), value)

    # ---------------------------------------------------------- menjalankan giliran
    frames: list = []

    async def turn(message: str, conv: dict, *, stop_at: str | None = None, how: str = "", release=None, channel: str = "desktop", **kwargs):
        arguments = dict(message=message, conversation=conv, user_name="Uji", file_refs=[], file_context=None,
                         temporary_file_paths=[], protocol_version=2)
        arguments.update(kwargs)
        await drive(lambda: stream_response._stream_chat_response(**arguments), conv.get("id"), channel=channel, stop_at=stop_at, how=how, release=release)

    async def drive(make, conversation_id, *, channel: str = "desktop", stop_at: str | None = None, how: str = "", release=None, **scope):
        previous = run_context.current()
        context = replace(previous, channel=channel, cancel_event=threading.Event() if how == "stop" else None, outcome={},
                          task_id="run-uji", conversation_id=conversation_id, **scope)
        token = run_context.set_current(context)
        generator = make()

        async def consume():
            try:
                await read()
            finally:
                await generator.aclose()  # task yang sama, seperti server menutup aliran

        async def read():
            async for chunk in generator:
                for line in chunk.splitlines():
                    if line.startswith("data: "):
                        frame = json.loads(line[6:])
                        frames.append(frame)
                        if stop_at and frame.get("type") == stop_at:
                            if how == "stop":
                                context.cancel_event.set()
                                asyncio.current_task().cancel()  # sampai di await berikutnya DI DALAM generator
                                threading.Timer(0.3, release.set).start()
                            else:
                                release.set()
                                return

        task = asyncio.create_task(consume())
        try:
            await task
        except asyncio.CancelledError:
            events.append({"cancelled": True, "outcome": context.outcome})
        except BaseException as exc:  # noqa: BLE001 - jenis galat yang lolos ikut direkam
            events.append({"raised": type(exc).__name__})
        finally:
            run_context._current.reset(token)

    def new_conv(**scope) -> dict:
        return conversations.get_or_create_conversation(None, **scope)

    def fresh(conv: dict) -> dict:
        return conversations.get_or_create_conversation(conv["id"])

    def tree_args(conv: dict) -> dict:
        leaf = fresh(conv).get("active_leaf_id")
        return {"tree_parent_id": leaf, "tree_expected_leaf_id": leaf, "tree_context_leaf_id": leaf}

    def route(**fields) -> RouteResult:
        values = dict(intent="general", complexity="simple", task_kind="TEXT", model="model-uji", routing_mode="role",
                      task_class="chat", gate_level="direct", gate_reasons=())
        values.update(fields)
        return RouteResult(**values)

    # ---------------------------------------------------------- skenario
    scenarios: dict = {}

    def scenario(function):
        scenarios[function.__name__] = function
        return function

    def blocking(release: threading.Event, first: str, rest: str):
        def run():
            yield delta(first)
            release.wait(5)
            yield delta(rest)
        return run

    @scenario
    async def biasa_dua_giliran():
        conv = new_conv()
        script[:] = [[delta("Halo, "), delta("ini jawaban pertama yang cukup panjang.")]]
        await turn("halo, apa kabar?", conv)
        script[:] = [[delta("Jawaban kedua.")]]
        await turn("lanjutkan ceritanya", fresh(conv), **tree_args(conv))

    @scenario
    async def biasa_protokol_v1():
        await turn("halo", new_conv(), protocol_version=1)

    @scenario
    async def jawaban_panjang_dengan_catatan():
        script[:] = [[delta("Vaksin melatih sistem imun. " * 80)]]
        with mock.patch("explain_notes.generate_notes", lambda *_a: [{"title": "Imun", "body": "Sel memori."}]), \
                mock.patch("explain_notes.save_notes", lambda *a: events.append({"notes": a})):
            await turn("jelaskan secara rinci bagaimana vaksin bekerja", new_conv())

    @scenario
    async def tool_hitung():
        script[:] = [[call("calculate", {"expression": "12*34"})], [delta("Hasilnya 408.")]]
        await turn("berapa 12 kali 34?", new_conv())

    @scenario
    async def rumus_interaktif():
        script[:] = [[delta("Cicilannya [[calc:cicilan]] per bulan.")]]
        await turn("hitung cicilan pinjaman 50 juta bunga 1% per bulan selama 24 bulan", new_conv())

    @scenario
    async def banding_tabel():
        script[:] = [[delta("Keduanya berbeda. " * 30)]]
        await turn("bandingkan dua pendekatan caching ini dalam tabel secara mendalam", new_conv())

    @scenario
    async def kartu_tanya():
        conv = new_conv()
        script[:] = [[delta("Sebentar. "), asking()]]
        await turn("buatkan rencana liburan", conv)

    @scenario
    async def kartu_izin_tool():
        conv = new_conv()
        with mock.patch("permissions.forbidden_reason", lambda _path: None):  # folder sementara ada di AppData; tulisannya tidak pernah jalan
            chat_data.set_work_folder(conv["id"], str(work))
            script[:] = [[call("write_file", {"path": "catatan.txt", "content": "isi"})]]
            await turn("tulis berkas catatan.txt berisi isi", fresh(conv))

    @scenario
    async def putus_sambungan():
        release = threading.Event()
        script[:] = [blocking(release, "Potongan pertama yang cukup panjang untuk dikirim.\n\n", "Sisa.")]
        await turn("ceritakan sesuatu", new_conv(), stop_at="segment_delta", how="disconnect", release=release)

    @scenario
    async def tombol_stop():
        release = threading.Event()
        script[:] = [blocking(release, "Potongan pertama yang cukup panjang untuk dikirim.\n\n", "Sisa.")]
        await turn("ceritakan sesuatu", new_conv(), stop_at="segment_delta", how="stop", release=release)

    @scenario
    async def stop_sesudah_tool():
        release = threading.Event()
        script[:] = [[delta("Saya hitung dulu.\n\n"), call("calculate", {"expression": "1+1"})], blocking(release, "Dua.\n\n", "Sisa.")]
        await turn("berapa 1+1?", new_conv(), stop_at="tool_activity", how="stop", release=release)

    @scenario
    async def galat_penyedia_di_awal():
        script[:] = [ProviderError("rahasia sk-abc123", status=401, kind="auth")] * 6
        await turn("halo", new_conv())

    @scenario
    async def galat_penyedia_di_tengah():
        script[:] = [[delta("Sebagian jawaban.\n\n"), ProviderError("putus sk-abc123", status=500, kind="server")]]
        await turn("halo", new_conv())

    @scenario
    async def galat_v1():
        script[:] = [[delta("Sebagian."), ProviderError("putus", status=500, kind="server")]]
        await turn("halo", new_conv(), protocol_version=1)

    @scenario
    async def pindah_model_cadangan():
        script[:] = [ProviderError("429 sk-raw", status=429, kind="quota"), [delta("Dari cadangan.")]]
        with patch_main("classify_message", lambda **_k: route(model="old-404", fallback_model="fb-ant", fallback_models=("fb-ant",))):
            await turn("halo", new_conv())

    @scenario
    async def lanjut_otomatis_ulang_giliran():
        app_settings.update_ui_settings({"auto_continue_on_quota": True})
        script[:] = [ProviderError("limit", status=429, kind="quota", retry_after=120.0)] * 8
        await turn("tulis puisi pendek", new_conv())

    @scenario
    async def lanjut_otomatis_sambung_tool():
        app_settings.update_ui_settings({"auto_continue_on_quota": True})
        script[:] = [[delta("Menghitung.\n\n"), call("calculate", {"expression": "2+2"})]] + [
            ProviderError("limit", status=429, kind="quota", retry_after=90.0)] * 8
        await turn("berapa 2+2?", new_conv())

    @scenario
    async def incognito():
        history = [{"role": "user", "text": "tadi"}, {"role": "assistant", "text": "iya"}]
        script[:] = [[delta("Rahasia aman.")]]
        await turn("ingat ya, saya suka tabel", {"id": None, "running_summary": None}, incognito=True, client_history=history)

    @scenario
    async def incognito_galat():
        script[:] = [[delta("Sebagian.\n\n"), ProviderError("putus", status=500, kind="server")]]
        await turn("halo", {"id": None, "running_summary": None}, incognito=True, client_history=[])

    def side(conv: dict) -> dict:
        anchor = conversations.insert_message(conv["id"], "user", "pertanyaan utama")
        tab = side_chat.create_tab(conv["id"], anchor["id"], [{"role": "user", "content": "awal side"}])
        return {"side_chat_mode": True, "side_chat_id": tab["id"], "client_history": [{"role": "user", "text": "pertanyaan utama"}]}

    @scenario
    async def side_chat_biasa():
        conv = new_conv()
        args = side(conv)
        script[:] = [[call("calculate", {"expression": "3*3"})], [delta("Sembilan.")]]
        await turn("ingat ya, saya suka angka. berapa 3*3?", conv, **args)

    @scenario
    async def side_chat_kartu():
        conv = new_conv()
        args = side(conv)
        script[:] = [[asking()]]
        await turn("bantu pilih", conv, **args)

    @scenario
    async def giliran_bot():
        bot_teams.create_team("uji", "Tim Uji", team_id="tim-uji", description="Tim untuk rekaman")
        bots.create_bot("tim-uji", "peneliti", "Peneliti Uji", bot_id="bot-uji", role_tag="umum", description="Meneliti")
        bots.set_bot_doc("bot-uji", "soul", "Kamu teliti dan ringkas.")
        script[:] = [[delta("Siap.")]]
        await turn("apa tugasmu?", new_conv(team_id="tim-uji", bot_id="bot-uji"))

    @scenario
    async def mesin_cli():
        conv = new_conv()
        conversations.set_engine(conv["id"], "claude-code", None)

        async def run_turn(*args):
            events.append({"engine": [args[0], args[1], args[2].mode, args[3]]})
            yield EngineEvent("text_delta", {"text": "Dari mesin."})
            yield EngineEvent("tool_started", {"call_id": "t1", "name": "Read", "input": {"file_path": "a"}, "kind": "read"})
            yield EngineEvent("tool_finished", {"call_id": "t1", "output": "isi"})
            yield EngineEvent("usage", {"input_tokens": 7, "output_tokens": 3})
            steer_inbox.add(conv["id"], "catatan susulan")
            yield EngineEvent("turn_done", {"reason": "completed"})

        with mock.patch.object(sessions, "run_turn", run_turn):
            await turn("halo mesin", fresh(conv))

    @scenario
    async def mesin_cli_galat():
        conv = new_conv()
        conversations.set_engine(conv["id"], "claude-code", None)

        async def run_turn(*_args):
            yield EngineEvent("text_delta", {"text": "Setengah."})
            yield EngineEvent("error", {"code": "quota_exhausted"})

        with mock.patch.object(sessions, "run_turn", run_turn):
            await turn("halo mesin", fresh(conv))

    def long_conversation() -> dict:
        conv = new_conv()
        leaf = None
        for index in range(60):
            row = conversations.insert_message(conversation_id=conv["id"], role="user" if index % 2 == 0 else "assistant",
                                               content=f"pesan {index} " + "isi " * 500, parent_id=leaf)
            conversations.advance_active_leaf(conv["id"], leaf, row["id"])
            db.execute("UPDATE messages SET created_at = ? WHERE id = ?", (f"2026-01-01T00:{index:02d}:00.000000+00:00", row["id"]))
            leaf = row["id"]
        return conv

    @scenario
    async def kompaksi_otomatis():
        conv = long_conversation()
        provider_router.upsert_model("kecil", "p_gem", "kecil", {"max_output_tokens": 1024, "input_token_limit": 8000})
        script[:] = [[delta("Lanjut.")]]
        with patch_main("classify_message", lambda **_k: route(model="kecil")):
            await turn("lanjutkan", fresh(conv), **tree_args(conv))

    @scenario
    async def sumber_luar_webhook():
        script[:] = [[delta("Diterima.")]]
        await turn("mulai sekarang selalu jawab pakai tabel ya", new_conv(), channel="webhook")

    @scenario
    async def preferensi_pemilik():
        await turn("mulai sekarang selalu jawab singkat ya", new_conv())

    @scenario
    async def steer_disisipkan():
        conv = new_conv()

        def first():
            steer_inbox.add(conv["id"], "pakai angka romawi")
            yield call("calculate", {"expression": "4+4"})

        script[:] = [first, [delta("VIII.")]]
        await turn("berapa 4+4?", conv)

    @scenario
    async def gambar():
        with patch_main("classify_message", lambda **_k: route(task_kind="IMAGE_GEN", intent="image")):
            await turn("buatkan gambar kucing", new_conv())

    @scenario
    async def berkas_perlu_klarifikasi():
        with patch_main("prepare_file_turn", lambda *_a: SimpleNamespace(status="ambiguous", question="Versi yang mana?", needs_clarification=True)):
            await turn("ringkas berkas", new_conv(), file_context=FileContext(available=True, name="a.pdf", mime_type="application/pdf"))

    @scenario
    async def rencana_dan_perbaikan_diagram():
        conv = new_conv()
        import plan_mode
        import work_mode

        work_mode.set_mode(conv["id"], "plan")
        assert plan_mode.is_active(conv["id"])
        script[:] = [[delta("Rencana.")]]
        await turn("buatkan rencana merapikan folder", fresh(conv), repair_block="PERBAIKI DIAGRAM: uji.")

    @scenario
    async def tujuan_aktif():
        conv = new_conv()
        goal.set_goal(conv["id"], "selesaikan laporan")
        script[:] = [[delta("Kemajuan.")]]
        await turn("lanjutkan laporan", fresh(conv))

    @scenario
    async def lampiran_arsip():
        conv = new_conv()
        db.execute("UPDATE conversations SET archived = 1 WHERE id = ?", (conv["id"],))
        source = work / "unggah.txt"
        source.write_text("isi berkas", encoding="utf-8")
        temporary = work / "sementara.txt"
        temporary.write_text("x", encoding="utf-8")
        await turn("lihat berkas ini", fresh(conv), temporary_file_paths=[str(temporary)],
                   upload_candidates=[{"name": "unggah.txt", "mime_type": "text/plain", "path": str(source)}])
        events.append({"temporary_left": temporary.exists()})

    # ---------------------------------------------------------- lanjutan kartu dan lanjut otomatis (31e.5 bagian B)
    def card() -> dict:
        return next(f for f in reversed(frames) if f.get("type") == "ask_user_question")

    async def answer(pick: str | None = None, *, other: str = "", protocol: int = 2, channel: str = "desktop", pending_id: str | None = None, **how):
        frame = card()
        question = frame["questions"][0]
        reply = {"question": question["question"], "selected": [pick or question["options"][0]["label"]]}
        if other:
            reply["other_text"] = other
        body = AskUserQuestionResponseRequest(pending_id=pending_id or frame["pending_id"], answers=[reply])
        try:
            pending = await asyncio.to_thread(run_context.run_in_channel, channel, resume_response._prepare_ask_user_response, body)
        except HTTPException as exc:
            events.append({"refused": exc.status_code, "detail": exc.detail})
            return
        side_id = pending.get("side_chat_id")
        await drive(lambda: resume_response._stream_ask_user_response(pending, [a.model_dump() for a in body.answers], protocol),
                    pending.get("conversation_id") or frame.get("conversation_id"), channel=channel,
                    side_chat_id=side_id, is_side_chat=bool(side_id), **how)

    async def approval_turn(message: str = "tulis berkas catatan.txt berisi isi", conv: dict | None = None, before: str = "", **kwargs) -> dict:
        conv = conv or new_conv()
        chat_data.set_work_folder(conv["id"], str(work))
        write = call("write_file", {"path": str(work / "catatan.txt"), "content": "isi"})
        script[:] = [[delta(before), write] if before else [write]]
        await turn(message, fresh(conv), **kwargs)
        return conv

    def approval_scenario(function):
        async def run():
            (work / "catatan.txt").unlink(missing_ok=True)
            with mock.patch("permissions.forbidden_reason", lambda _path: None), \
                    mock.patch("folder_gate.card_confirmed", lambda *_a, **_k: True):  # folder sementara ada di AppData; dialog Windows dianggap sah
                await function()
            events.append({"written": (work / "catatan.txt").exists()})
        scenarios[function.__name__] = run
        return run

    @scenario
    async def lanjut_izin_tanpa_konfirmasi():
        with mock.patch("permissions.forbidden_reason", lambda _path: None):
            await approval_turn()
            await answer("Allow once")  # tanpa dialog Windows: ditolak sebelum klaim, kartu tetap menunggu
        await answer("Deny")

    @approval_scenario
    async def lanjut_izin_izinkan():
        conv = await approval_turn(before="Saya tulis dulu.\n\n")

        def reply():
            steer_inbox.add(conv["id"], "catatan susulan")
            yield delta("Sudah ditulis.")

        script[:] = [reply]
        await answer("Allow once")

    @approval_scenario
    async def lanjut_izin_izinkan_sesi_v1():
        await approval_turn(protocol_version=1)
        script[:] = [[delta("Sudah.")]]
        await answer("Allow for this chat", protocol=1)

    @approval_scenario
    async def lanjut_izin_tolak():
        await approval_turn(before="Saya tulis dulu.\n\n")
        await answer("Deny")

    @approval_scenario
    async def lanjut_izin_tolak_dengan_catatan_v1():
        await approval_turn(protocol_version=1)
        await answer("Deny", other="jangan di situ", protocol=1)

    @approval_scenario
    async def lanjut_izin_kedaluwarsa():
        await approval_turn()
        with mock.patch("approval_policy.timeout_seconds", lambda: -1):
            await answer("Allow once")

    @approval_scenario
    async def lanjut_izin_kirim_ulang():
        await approval_turn()
        first = card()["pending_id"]
        script[:] = [[delta("Sudah.")]]
        await answer("Allow once")
        await answer("Allow once", pending_id=first)

    @approval_scenario
    async def lanjut_izin_simpan_gagal():
        await approval_turn()
        script[:] = [[delta("Sudah.")]]
        with patch_main("finalize_pending_tool_call", side_effect=RuntimeError("db mati")):
            await answer("Allow once")
        script[:] = [[delta("Sudah lagi.")]]
        await answer("Allow once")

    @approval_scenario
    async def lanjut_izin_stop():
        await approval_turn(before="Saya tulis dulu.\n\n")
        release = threading.Event()
        script[:] = [blocking(release, "Potongan pertama yang cukup panjang untuk dikirim.\n\n", "Sisa.")]
        await answer("Allow once", stop_at="segment_delta", how="stop", release=release)

    @approval_scenario
    async def lanjut_izin_putus_lalu_ulang():
        await approval_turn()
        release = threading.Event()
        script[:] = [blocking(release, "Potongan pertama yang cukup panjang untuk dikirim.\n\n", "Sisa.")]
        await answer("Allow once", stop_at="segment_delta", how="disconnect", release=release)
        await asyncio.sleep(0.2)
        await answer("Deny")

    @approval_scenario
    async def lanjut_izin_galat_penyedia():
        await approval_turn()
        script[:] = [[delta("Sebagian.\n\n"), ProviderError("putus sk-abc123", status=500, kind="server")]]
        await answer("Allow once")

    @approval_scenario
    async def lanjut_izin_galat_v1():
        await approval_turn(protocol_version=1)
        script[:] = [ProviderError("rahasia sk-abc123", status=401, kind="auth")] * 6
        await answer("Allow once", protocol=1)

    @approval_scenario
    async def lanjut_izin_model_cadangan():
        with patch_main("classify_message", lambda **_k: route(model="old-404", fallback_model="fb-ant", fallback_models=("fb-ant",))):
            await approval_turn()
        script[:] = [ProviderError("429 sk-raw", status=429, kind="quota"), [delta("Dari cadangan.")]]
        await answer("Allow once")

    @approval_scenario
    async def lanjut_izin_lalu_kuota_dijadwalkan():
        app_settings.update_ui_settings({"auto_continue_on_quota": True})
        await approval_turn()
        script[:] = [ProviderError("limit", status=429, kind="quota", retry_after=90.0)] * 8
        await answer("Allow once")

    async def asked(message: str = "buatkan rencana liburan", conv: dict | None = None, before: str = "Sebentar. ", **kwargs) -> dict:
        conv = conv or new_conv()
        script[:] = [[delta(before), asking()] if before else [asking()]]
        await turn(message, conv, **kwargs)
        return conv

    @scenario
    async def lanjut_tanya_dijawab():
        conv = new_conv()
        goal.set_goal(conv["id"], "rencanakan liburan")
        await asked(conv=fresh(conv))
        script[:] = [[call("calculate", {"expression": "5*5"}, "c2")], [delta("Baik, pilihan A.")]]
        await answer("A", other="tapi hemat")

    @scenario
    async def lanjut_tanya_kosong():
        await asked(before="")
        script[:] = [[delta("")]] * 4
        await answer()

    @scenario
    async def lanjut_tanya_beruntun():
        conv = await asked(**tree_args(new_conv()))
        script[:] = [[delta("Satu lagi. "), call("calculate", {"expression": "1+2"}, "c2"), asking("c3")]]
        await answer("A")
        script[:] = [[delta("Selesai.")]]
        await answer("B")

    @approval_scenario
    async def lanjut_tanya_lalu_izin():
        conv = new_conv()
        chat_data.set_work_folder(conv["id"], str(work))
        await asked(conv=fresh(conv))
        script[:] = [[delta("Saya tulis. "), call("write_file", {"path": str(work / "catatan.txt"), "content": "isi"}, "c2")]]
        await answer("A")
        script[:] = [[delta("Ditulis.")]]
        await answer("Allow once")

    @scenario
    async def lanjut_tanya_kerangka_dan_rumus():
        await asked("hitung cicilan pinjaman 50 juta bunga 1% per bulan selama 24 bulan, bandingkan mendalam dalam tabel")
        script[:] = [[asking("c2")]]
        await answer("A")
        script[:] = [[delta("Cicilannya [[calc:cicilan]] per bulan.")]]
        await answer("B")

    @scenario
    async def lanjut_tanya_dengan_berkas():
        conv = new_conv()
        source = work / "lampiran.txt"
        source.write_text("isi berkas", encoding="utf-8")
        await asked("lihat berkas ini", conv=conv, upload_candidates=[{"name": "lampiran.txt", "mime_type": "text/plain", "path": str(source)}])
        script[:] = [[delta("Sudah dilihat.")]]
        await answer("A")

    @scenario
    async def lanjut_tanya_bot():
        bot_teams.create_team("uji", "Tim Uji", team_id="tim-uji", description="Tim untuk rekaman", allowed_tools=["ask_user_question", "calculate"])
        bots.create_bot("tim-uji", "peneliti", "Peneliti Uji", bot_id="bot-uji", role_tag="umum", description="Meneliti")
        bots.set_bot_doc("bot-uji", "soul", "Kamu teliti dan ringkas.")
        await asked(conv=new_conv(team_id="tim-uji", bot_id="bot-uji"))
        script[:] = [[delta("Siap.")]]
        await answer("A")

    @scenario
    async def lanjut_tanya_bot_dimatikan():
        bot_teams.create_team("uji", "Tim Uji", team_id="tim-uji", description="Tim untuk rekaman", allowed_tools=["ask_user_question", "calculate"])
        bots.create_bot("tim-uji", "peneliti", "Peneliti Uji", bot_id="bot-uji", role_tag="umum", description="Meneliti")
        bots.set_bot_doc("bot-uji", "soul", "Kamu teliti dan ringkas.")
        await asked(conv=new_conv(team_id="tim-uji", bot_id="bot-uji"))
        db.execute("UPDATE bots SET archived = 1 WHERE id = 'bot-uji'")
        await answer("A")

    @scenario
    async def lanjut_tanya_side_chat():
        conv = new_conv()
        args = side(conv)
        await asked("bantu pilih", conv=conv, **args)
        script[:] = [[delta("Lagi. "), asking("c2")]]
        await answer("A")
        script[:] = [[call("calculate", {"expression": "3*3"}, "c3")], [delta("Sembilan.")]]
        await answer("B")

    @scenario
    async def lanjut_tanya_side_chat_galat():
        conv = new_conv()
        args = side(conv)
        await asked("bantu pilih", conv=conv, **args)
        app_settings.update_ui_settings({"auto_continue_on_quota": True})
        script[:] = [ProviderError("limit", status=429, kind="quota", retry_after=90.0)] * 8
        await answer("A")

    PLAN = {"goal": "rapikan folder", "steps": [{"text": "baca isi folder"}], "risks": ["tidak ada"]}

    async def planned(conv: dict, **kwargs) -> None:
        import work_mode

        work_mode.set_mode(conv["id"], "plan")
        script[:] = [[call("propose_plan", PLAN)]]
        await turn("buatkan rencana merapikan folder", fresh(conv), **kwargs)

    @scenario
    async def lanjut_rencana_revisi_lalu_jalan():
        conv = new_conv()
        await planned(conv)
        script[:] = [[call("propose_plan", PLAN, "c2")]]
        await answer("Revise", other="lebih singkat")
        script[:] = [[delta("Dikerjakan.")]]
        await answer("Run in Manual")

    @scenario
    async def lanjut_rencana_side_chat():
        conv = new_conv()
        args = side(conv)
        await planned(conv, **args)
        script[:] = [[delta("Dikerjakan.")]]
        await answer("Run in Auto")

    async def secret(save: bool, pick: str | None) -> None:
        conv = new_conv()
        script[:] = [[call("request_secret", {"name": "kunci_uji", "service": "Layanan Uji", "reason": "perlu kunci"})]]
        await turn("pakai layanan uji", conv)
        if save:
            tools_secret.fill(card()["pending_id"], "nilai-rahasia-uji", None)
        script[:] = [[delta("Lanjut.")]]
        await answer(pick)

    @scenario
    async def lanjut_rahasia_disimpan():
        await secret(True, None)

    @scenario
    async def lanjut_rahasia_batal():
        await secret(False, "Cancel")

    async def connection(connected: bool, pick: int) -> None:
        conv = new_conv()
        state = ["sign_in"]
        target = {"id": "uji", "name": "Uji", "url": "https://uji.test/mcp", "transport": "http", "env": {}}
        with mock.patch.object(tools_connect, "state_of", lambda _id: (state[0], target)), \
                mock.patch.object(mcp_manager.manager, "forget_attempt", lambda _id: None):
            script[:] = [[call("request_connection", {"server": "uji", "reason": "perlu data"})]]
            await turn("ambil data dari uji", conv)
            if connected:
                state[0] = "connected"
            script[:] = [[delta("Lanjut.")]]
            question = card()["questions"][0]
            await answer(question["options"][pick]["label"])

    @scenario
    async def lanjut_koneksi_tersambung():
        await connection(True, 0)

    @scenario
    async def lanjut_koneksi_batal():
        await connection(False, -1)

    async def continued(*, protocol: int = 2, attempt: int | None = None, **how) -> None:
        task = db.row("SELECT * FROM auto_continue_tasks ORDER BY rowid DESC LIMIT 1")
        if attempt is not None:
            task = {**task, "attempt": attempt}
        await drive(lambda: resume_response._stream_auto_continue_loop(task, protocol), task["conversation_id"], **how)

    async def quota_stopped() -> None:
        app_settings.update_ui_settings({"auto_continue_on_quota": True})
        script[:] = [[delta("Menghitung.\n\n"), call("calculate", {"expression": "2+2"})]] + [
            ProviderError("limit", status=429, kind="quota", retry_after=90.0)] * 8
        await turn("berapa 2+2?", new_conv())

    @scenario
    async def otomatis_selesai():
        await quota_stopped()
        script[:] = [[call("calculate", {"expression": "4+4"}, "c2")], [delta("Empat.")]]
        await continued()

    @scenario
    async def otomatis_selesai_v1_kosong():
        await quota_stopped()
        script[:] = [[delta("")]] * 4
        await continued(protocol=1)

    @scenario
    async def otomatis_kartu_lalu_dijawab():
        await quota_stopped()
        script[:] = [[delta("Pilih dulu. "), asking("c2")]]
        await continued()
        script[:] = [[delta("Selesai.")]]
        await answer("A")

    @scenario
    async def otomatis_kuota_lagi():
        await quota_stopped()
        script[:] = [ProviderError("limit", status=429, kind="quota", retry_after=90.0)] * 8
        await continued()

    @scenario
    async def otomatis_galat():
        await quota_stopped()
        script[:] = [[delta("Sebagian.\n\n"), ProviderError("putus sk-abc123", status=500, kind="server")]]
        await continued(protocol=1)

    @scenario
    async def otomatis_putus():
        await quota_stopped()
        release = threading.Event()
        script[:] = [blocking(release, "Potongan pertama yang cukup panjang untuk dikirim.\n\n", "Sisa.")]
        await continued(stop_at="segment_delta", how="disconnect", release=release)

    @scenario
    async def otomatis_stop():
        await quota_stopped()
        release = threading.Event()
        script[:] = [blocking(release, "Potongan pertama yang cukup panjang untuk dikirim.\n\n", "Sisa.")]
        await continued(stop_at="segment_delta", how="stop", release=release)

    # ---------------------------------------------------------- jalankan
    recorded: dict = {}
    only = os.environ.get("REC_ONLY")
    with ExitStack() as stack:
        for patcher in patches:
            stack.enter_context(patcher)
        for name, function in scenarios.items():
            if only and name not in only.split(","):
                continue
            db.reset(":memory:")
            provider_router.invalidate_role_cache()
            model_health.reset_memory()
            key_pool.reset_memory()
            provider_router.upsert_provider("p_gem", "gemini", "Gemini", enabled=1)
            provider_router.upsert_provider("p_ant", "anthropic", "Anthropic", base_url="https://ant.test", enabled=1)
            provider_router.upsert_model("old-404", "p_gem", "old-404", {"max_output_tokens": 8192})
            provider_router.upsert_model("fb-ant", "p_ant", "fb-ant", {"max_output_tokens": 4096})
            before = snapshot()
            script.clear()
            events.clear()
            frames.clear()
            run_context.set_current(run_context.RunContext(channel="desktop"))
            asyncio.run(function())  # menunggu juga pekerjaan di executor (status idle sesudah putus)
            for thread in threading.enumerate():
                if thread is not threading.current_thread() and not thread.daemon:
                    thread.join(2)
            after = snapshot()
            changed = {table: {"added": [r for r in rows if r not in before.get(table, [])],
                               "removed": len([r for r in before.get(table, []) if r not in rows])}
                       for table, rows in after.items() if rows != before.get(table, [])}
            ids: dict = {}
            recorded[name] = {
                "frames": clean(frames, ids),
                "events": clean(events, ids),
                "db": {table: {"added": [clean(json.loads(r), ids) for r in value["added"]], "removed": value["removed"]}
                       for table, value in changed.items()},
            }
    db.close()
    return recorded


def _text(case: dict) -> list:
    return json.dumps(case, ensure_ascii=False, indent=1, sort_keys=True).splitlines()


def _save(recorded: dict) -> None:
    RECORDING.write_bytes(gzip.compress(json.dumps(recorded, ensure_ascii=False, sort_keys=True).encode("utf-8"), mtime=0))
    print(len(recorded), "kasus direkam ->", RECORDING.name, RECORDING.stat().st_size, "byte")


def _load() -> dict:
    return json.loads(gzip.decompress(RECORDING.read_bytes()).decode("utf-8"))


# Lanjutan yang berakhir gagal atau Stop: kartunya dikembalikan menunggu.
FAILED_RESUMES = ("lanjut_izin_galat_v1", "lanjut_izin_galat_penyedia", "lanjut_izin_lalu_kuota_dijadwalkan", "lanjut_izin_stop",
                  "lanjut_tanya_bot_dimatikan", "lanjut_tanya_side_chat_galat")


def _without_context_log(value):
    """31e.7b menambah kolom `messages.context_log`, sesudah rekaman ini; isinya diuji di test_agent_context_selector.
    31e.11c2 menambah ``context_profile`` di state kartu jeda, diuji di test_context_profile_turn."""
    if isinstance(value, dict):
        return {key: _without_context_log(item) for key, item in value.items() if key not in ("context_log", "context_profile")}
    return [_without_context_log(item) for item in value] if isinstance(value, list) else value


def _stable(name: str, case: dict) -> dict:
    """Status idle penutup (tanpa ``unread``) ditulis dari thread executor, jadi posisinya tidak tentu: taruh di akhir."""
    case = _without_context_log(case)
    if name == "kartu_izin_tool" or name.startswith(("lanjut_izin", "lanjut_tanya_lalu_izin")):  # kasus dengan folder kerja: panjang dan sha-nya ikut panjang path TEMP mesin
        case = json.loads(re.sub(r'"(args_sha|system_instruction_chars|content_chars)": ("[0-9a-f]+"|\d+)', r'"\1": "<path>"', json.dumps(case)))
    if name in FAILED_RESUMES:
        # Temuan 31e.5: sesudah lanjutan gagal, pelepasan kartu (awaiting_input) dan status idle berjalan di dua thread; urutannya tidak tentu.
        case = json.loads(re.sub(r'"ai_status": "(idle|awaiting_input)"', '"ai_status": "<balapan>"', json.dumps(case)))
    events = case.get("events", [])
    late = [e for e in events if set(e) == {"conversation", "status"} and e["status"] == "idle"]
    late += [e for e in events if "generate" in e and "Write a short title" in json.dumps(e["messages"])]  # judul: thread latar
    late += [e for e in events if "judge" in e]  # penilai goal: thread latar
    return {**case, "events": [e for e in events if e not in late] + late}


# ------------------------------------------------------------------ proses induk

def _child_env(data_dir: str) -> dict:
    env = {key: value for key, value in os.environ.items() if not key.upper().startswith(("AI_", "WORKS_"))}
    env.update(
        WORKS_DATA_DIR=data_dir,
        WORKS_CATALOG_FEED_DIR=str(Path(data_dir) / "catalog-feed"),
        WORKS_DB_PATH=str(Path(data_dir) / "rekaman.db"),
        WORKS_TIMEZONE="Asia/Jakarta",
        AI_CANARY_MODE="all",
        AI_CONVERSATION_TREE="on",
        RETENTION_SWEEP_ENABLED="false",
        GEMINI_API_KEY="offline-dummy-key",
        TAVILY_API_KEY="",
        HTTP_PROXY="http://127.0.0.1:9",
        HTTPS_PROXY="http://127.0.0.1:9",
        NO_PROXY="127.0.0.1,localhost",
        PYTHONDONTWRITEBYTECODE="1",
        PYTHON_DOTENV_DISABLED="1",
        PYTHONIOENCODING="utf-8",
        PYTHONHASHSEED="0",
    )
    return env


def record_current() -> dict:
    """Rekam perilaku kode saat ini di proses anak dengan folder data sekali pakai."""
    with tempfile.TemporaryDirectory(prefix="works-rekaman-", ignore_cleanup_errors=True) as folder:
        output = Path(folder) / "hasil.json"
        completed = subprocess.run(
            [sys.executable, str(Path(__file__).resolve()), "--dump", str(output)],
            cwd=str(HERE), env=_child_env(str(Path(folder) / "data")),
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=600,
        )
        if completed.returncode != 0:
            raise AssertionError("perekam gagal:\n" + completed.stderr[-4000:])
        return json.loads(output.read_text(encoding="utf-8"))


class TurnRecordingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.expected = _load()
        cls.actual = record_current()

    def test_same_cases(self):
        self.assertEqual(sorted(self.actual), sorted(self.expected))

    def test_behaviour_is_identical(self):
        different = [name for name in sorted(self.expected) if _stable(name, self.actual.get(name, {})) != _stable(name, self.expected[name])]
        if different:
            name = different[0]
            diff = difflib.unified_diff(_text(_stable(name, self.expected[name])), _text(_stable(name, self.actual.get(name, {}))), "rekaman", "sekarang", lineterm="", n=2)
            self.fail(f"{len(different)} dari {len(self.expected)} kasus berbeda ({', '.join(different)}); contoh {name}:\n"
                      + "\n".join(list(diff)[:60]))


if __name__ == "__main__":
    if sys.argv[1:2] == ["--dump"]:
        Path(sys.argv[2]).write_text(json.dumps(_collect(), ensure_ascii=False), encoding="utf-8")
    elif sys.argv[1:] == ["--record"]:
        if RECORDING.exists():
            raise SystemExit("rekaman sudah ada; hapus sendiri hanya bila perilaku SENGAJA berubah")
        _save(record_current())
    elif sys.argv[1:] == ["--record-new"]:
        old, data = _load(), record_current()
        changed = [name for name, case in old.items() if _stable(name, data.get(name, {})) != _stable(name, case)]
        if changed:
            raise SystemExit(f"ditolak: {len(changed)} kasus lama berbeda, contoh {changed[0]}")
        _save({**old, **{name: case for name, case in data.items() if name not in old}})
    else:
        unittest.main()
