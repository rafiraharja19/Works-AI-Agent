# Lapisan provider (Fase 2)

Kode di `providers/` menerjemahkan satu bentuk API LLM ke antarmuka netral. Sisa aplikasi hanya melihat tipe netral; tipe SDK
(`google.genai.types`) hanya boleh muncul di `providers/gemini.py` dan kode kapabilitas khusus Gemini (gambar, TTS, unggah file).

| Konsep | Bentuk | Berkas |
|---|---|---|
| Pesan | `{"role": "user"/"assistant", "parts": [...]}`; part `text`, `file`, `inline`, `tool_call`, `tool_result` | `providers/messages.py` |
| Tool | `FunctionDeclaration(name, description, parameters)` + `Tool(function_declarations=[...])`; `json_schema` menormalkan `OBJECT` -> `object` | `providers/tools.py`, `providers/schema.py` |
| Permintaan | `TurnRequest(model, messages, system_instruction, tools, temperature, max_output_tokens, tool_mode, allowed_tools)` | `providers/base.py` |
| Keluaran | `Delta(text, parts, raw)` per potongan stream; `GenerateResult(text, tool_calls, raw)` | `providers/base.py` |
| Galat | `classify_error` -> `quota` / `transient` / `permanent` | `providers/errors.py` |

`provider_data` pada part model adalah representasi asli provider (mis. `thought_signature` Gemini). Ia harus ikut disimpan di riwayat dan
state pause/resume, dan hanya dibaca oleh adapter yang sama; adapter lain mengabaikannya.

## Pause/resume `ask_user_question`
`resumable_state["contents"]` di `pending_tool_calls` berisi pesan netral (bukan dump SDK). `gemini_client.resume_agentic_stream` memanggil
`providers.gemini.legacy_contents_to_neutral`, sehingga state lama berformat Gemini (`function_call` di dalam part) tetap bisa dilanjutkan.

## Status migrasi (Fase 2)
Sudah netral: loop agentik, `generate`, `generate_stream`, `generate_forced_tool_calls`, `generate_once` (ringkasan, digest file, riset) lewat `GeminiAdapter`, deklarasi tool.
Adapter lain: `OpenAICompatAdapter` dan `AnthropicAdapter` (httpx, diuji dengan transport palsu; belum dipanggil oleh pipeline sampai router provider selesai).
Raw chunk adapter HTTP dibentuk ulang menjadi bentuk Gemini (`usage_metadata`, `candidates[0].finish_reason`) oleh `providers.common.telemetry_chunk` agar `ResponseTelemetry` tidak berubah.
Belum: pemanggil one-shot `client.models.generate_content` (`conversation_summary`, `chat_file_memory`, `research/stages`),
unggah file Gemini (`chat_pipeline/files.py`), gambar/TTS (`gemini_client.generate_image`, `generate_speech`).
