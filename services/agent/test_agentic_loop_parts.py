"""Tes regresi _run_agentic_loop: part function_call tidak boleh hilang.

Gemini mengirim function_call (+ thought_signature) di chunk awal lalu menutup
stream dengan chunk berisi text kosong. Versi lama menimpa model_content dengan
chunk terakhir sehingga function_call hilang dari riwayat (dan
`ask_user_question` mengulang pertanyaan yang sama saat di-resume).

Tanpa jaringan/API: klien Gemini diganti stream palsu.
Jalankan dari Backend/ai: python test_agentic_loop_parts.py
"""

from types import SimpleNamespace

from google.genai import types

import gemini_client
from providers.gemini import legacy_contents_to_neutral, to_sdk_contents
from gemini_client import _is_empty_text_part, _run_agentic_loop

SIGNATURE = b"\x01\x02\xfe\xffthought-signature"


def _chunk(*parts: types.Part, finish: bool = False) -> SimpleNamespace:
    content = types.Content(role="model", parts=list(parts))
    return SimpleNamespace(
        text="".join(p.text for p in parts if getattr(p, "text", None)) or None,
        candidates=[SimpleNamespace(content=content, finish_reason="STOP" if finish else None)],
    )


def _function_call_stream(name: str, args: dict) -> list:
    """Meniru pola nyata: chunk 0 = function_call + signature, chunk 1 = text kosong."""
    call = types.Part(
        function_call=types.FunctionCall(name=name, args=args),
        thought_signature=SIGNATURE,
    )
    return [_chunk(call), _chunk(types.Part(text=""), finish=True)]


class _FakeModels:
    def __init__(self, streams: list) -> None:
        self._streams = list(streams)
        self.received_contents: list = []

    def generate_content_stream(self, *, model, contents, config):
        # Salin daftar supaya snapshot tidak ikut berubah oleh mutasi in-place.
        self.received_contents.append(list(contents))
        return iter(self._streams.pop(0))


def _install_fake_client(streams: list) -> _FakeModels:
    fake = _FakeModels(streams)
    gemini_client.client = SimpleNamespace(models=fake)
    return fake


def _user(text: str) -> dict:
    return {"role": "user", "parts": [{"type": "text", "text": text}]}


def _part_kinds(content: types.Content) -> list:
    return [
        "function_call" if p.function_call else ("text" if p.text is not None else "other")
        for p in content.parts
    ]


def test_part_teks_kosong_dikenali() -> None:
    assert _is_empty_text_part(types.Part(text=""))
    assert not _is_empty_text_part(types.Part(text="halo"))
    assert not _is_empty_text_part(
        types.Part(function_call=types.FunctionCall(name="x", args={}))
    )
    assert not _is_empty_text_part(types.Part(text="", thought_signature=SIGNATURE))


def test_state_jeda_memuat_function_call_dan_signature() -> None:
    _install_fake_client(
        [
            _function_call_stream(
                "ask_user_question",
                {
                    "questions": [
                        {
                            "question": "Apa tujuan utama pemakaian laptop?",
                            "header": "Kebutuhan",
                            "options": [{"label": "Kuliah"}, {"label": "Kerja"}],
                        }
                    ]
                },
            )
        ]
    )
    ask_tool = types.Tool(
        function_declarations=[
            types.FunctionDeclaration(name="ask_user_question", description="tanya")
        ]
    )
    contents = [_user("Rekomendasikan laptop untukku")]

    items = list(
        _run_agentic_loop(
            messages=contents,
            model="m",
            tools=[ask_tool],
            tool_dispatcher=lambda *a, **k: ({}, None),
            system_instruction=None,
            temperature=0.7,
            staged_operations=[],
        )
    )

    paused = [i for i in items if isinstance(i, tuple) and i[0] == "__paused__"]
    assert len(paused) == 1
    state = paused[0][3]

    model_turn = state["contents"][-1]
    assert model_turn["role"] == "assistant"
    kinds = [p["type"] for p in model_turn["parts"]]
    assert kinds == ["tool_call"], kinds
    assert model_turn["parts"][0]["provider_data"]["thought_signature"], "thought_signature hilang"

    # Round-trip seperti resume_agentic_stream: signature harus kembali identik.
    restored = to_sdk_contents(legacy_contents_to_neutral(state["contents"]))[-1]
    assert restored.parts[0].thought_signature == SIGNATURE


def test_riwayat_tool_biasa_memuat_function_call_pada_iterasi_berikutnya() -> None:
    fake = _install_fake_client(
        [
            _function_call_stream("web_search", {"query": "ai indonesia"}),
            [_chunk(types.Part(text="Jawaban akhir."), finish=True)],
        ]
    )
    search_tool = types.Tool(
        function_declarations=[
            types.FunctionDeclaration(name="web_search", description="cari")
        ]
    )

    items = list(
        _run_agentic_loop(
            messages=[_user("Berita AI terbaru")],
            model="m",
            tools=[search_tool],
            tool_dispatcher=lambda name, args: ({"results": []}, None),
            system_instruction=None,
            temperature=0.7,
            staged_operations=[],
        )
    )

    assert "Jawaban akhir." in [i for i in items if isinstance(i, str)]
    second_request = fake.received_contents[1]
    # user, model(function_call), user(function_response)
    assert [c.role for c in second_request] == ["user", "model", "user"]
    assert _part_kinds(second_request[1]) == ["function_call"]
    assert second_request[1].parts[0].thought_signature == SIGNATURE
    assert second_request[2].parts[0].function_response.name == "web_search"


def test_teks_pembuka_sebelum_function_call_tetap_disimpan() -> None:
    call = types.Part(
        function_call=types.FunctionCall(name="web_search", args={"query": "x"}),
        thought_signature=SIGNATURE,
    )
    fake = _install_fake_client(
        [
            [
                _chunk(types.Part(text="Saya cari dulu. ")),
                _chunk(call),
                _chunk(types.Part(text=""), finish=True),
            ],
            [_chunk(types.Part(text="Selesai."), finish=True)],
        ]
    )
    search_tool = types.Tool(
        function_declarations=[
            types.FunctionDeclaration(name="web_search", description="cari")
        ]
    )

    list(
        _run_agentic_loop(
            messages=[_user("cari x")],
            model="m",
            tools=[search_tool],
            tool_dispatcher=lambda name, args: ({"results": []}, None),
            system_instruction=None,
            temperature=0.7,
            staged_operations=[],
        )
    )

    assert _part_kinds(fake.received_contents[1][1]) == ["text", "function_call"]


def test_tool_tidak_dideklarasikan_ditolak_tanpa_dispatch() -> None:
    calculate_tool = types.Tool(
        function_declarations=[
            types.FunctionDeclaration(name="calculate", description="hitung")
        ]
    )
    # Deklarasi kosong/None juga harus menolak semua function call.
    for tools in ([calculate_tool], [], None):
        fake = _install_fake_client(
            [
                _function_call_stream("open_file", {"file_id": "f"}),
                [_chunk(types.Part(text="Jawaban tanpa membaca file."), finish=True)],
            ]
        )
        dispatched: list[str] = []

        def dispatcher(name: str, args: dict) -> tuple[dict, None]:
            dispatched.append(name)
            return {"content": "Isi file palsu."}, None

        items = list(
            _run_agentic_loop(
                messages=[_user("Baca file ini")],
                model="m",
                tools=tools,
                tool_dispatcher=dispatcher,
                system_instruction=None,
                temperature=0.7,
                staged_operations=[],
            )
        )

        assert dispatched == [], dispatched
        assert "Jawaban tanpa membaca file." in items
        assert not any(
            isinstance(item, tuple) and item[0] in {"__tool_call__", "__tool_result__"}
            for item in items
        )
        assert len(fake.received_contents) == 2
        second_request = fake.received_contents[1]
        assert [content.role for content in second_request] == ["user", "model", "user"]
        response_parts = second_request[-1].parts
        assert len(response_parts) == 1
        response = response_parts[0].function_response
        assert response.name == "open_file"
        assert response.response["error"] == "tool_unavailable"
        assert response.response["message"]


def test_giliran_campuran_hanya_dispatch_tool_sah_dan_menjaga_urutan() -> None:
    calculate_tool = types.Tool(
        function_declarations=[
            types.FunctionDeclaration(name="calculate", description="hitung")
        ]
    )
    calls: list[types.Part] = [
        types.Part(
            function_call=types.FunctionCall(name="calculate", args={"expression": "1 + 1"}),
            thought_signature=SIGNATURE,
        ),
        types.Part(
            function_call=types.FunctionCall(name="open_file", args={"file_id": "f"}),
            thought_signature=SIGNATURE,
        ),
    ]
    # Uji kedua urutan agar penolakan tidak memindahkan function_response.
    for ordered_calls in (calls, list(reversed(calls))):
        fake = _install_fake_client(
            [
                [_chunk(*ordered_calls), _chunk(types.Part(text=""), finish=True)],
                [_chunk(types.Part(text="Hasilnya 2."), finish=True)],
            ]
        )
        dispatched: list[str] = []

        def dispatcher(name: str, args: dict) -> tuple[dict, None]:
            dispatched.append(name)
            return {"result": 2}, None

        items = list(
            _run_agentic_loop(
                messages=[_user("Hitung 1 + 1")],
                model="m",
                tools=[calculate_tool],
                tool_dispatcher=dispatcher,
                system_instruction=None,
                temperature=0.7,
                staged_operations=[],
            )
        )

        assert dispatched == ["calculate"], dispatched
        assert "Hasilnya 2." in items
        call = next(item for item in items if isinstance(item, tuple) and item[0] == "__tool_call__")
        assert call[1:3] == ("calculate", {"expression": "1 + 1"}) and call[3]  # 14b.B4a: argumen dan id ikut
        result = next(item for item in items if isinstance(item, tuple) and item[0] == "__tool_result__")
        assert result[1:3] == ("calculate", {"result": 2}) and result[3] == call[3] and isinstance(result[4], int)
        assert not any(
            isinstance(item, tuple)
            and item[0] in {"__tool_call__", "__tool_result__"}
            and item[1] == "open_file"
            for item in items
        )
        assert len(fake.received_contents) == 2
        second_request = fake.received_contents[1]
        responses = [part.function_response for part in second_request[-1].parts]
        assert [response.name for response in responses] == [
            part.function_call.name for part in ordered_calls
        ]
        responses_by_name = {response.name: response.response for response in responses}
        assert responses_by_name["calculate"] == {"result": 2}
        assert responses_by_name["open_file"]["error"] == "tool_unavailable"


if __name__ == "__main__":
    test_part_teks_kosong_dikenali()
    test_state_jeda_memuat_function_call_dan_signature()
    test_riwayat_tool_biasa_memuat_function_call_pada_iterasi_berikutnya()
    test_teks_pembuka_sebelum_function_call_tetap_disimpan()
    test_tool_tidak_dideklarasikan_ditolak_tanpa_dispatch()
    test_giliran_campuran_hanya_dispatch_tool_sah_dan_menjaga_urutan()
    print("OK")
