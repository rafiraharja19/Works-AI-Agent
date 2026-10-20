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
