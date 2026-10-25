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

## Provider sebagai data (`provider_router.py`, migrasi `0002_providers.sql`)
| Tabel | Isi |
|---|---|
| `providers` | `id`, `kind` (`gemini`/`openai_compat`/`anthropic`), `base_url`, `api_key_ref` (hanya referensi `env:NAMA`, bukan rahasia), `enabled`, `daily_request_limit`. Baris `gemini` di-seed oleh migrasi |
| `provider_models` | `model_id` (nama di aplikasi, unik), `provider_id`, `remote_name` (dikirim ke API), `capabilities` (JSON), harga opsional |
| `role_routes` | Urutan model per peran (`agent_step`, `vision`, `light`, ...): posisi 0 utama, sisanya fallback |
| `provider_usage` | Pemakaian harian (UTC) per provider: permintaan dan token |

`gemini_client._adapter(model)` memanggil `provider_router.adapter_for_model`: model terdaftar memakai adapter provider-nya, model tak terdaftar
(nama Gemini warisan) jatuh ke provider `gemini`. Adapter dibungkus `QuotaGuardedAdapter`: batas harian habis -> `ProviderError(kind="quota")`,
yang oleh `_stream_with_recovery` diperlakukan seperti 429 (pindah ke `fallback_model`, yang boleh milik provider lain).
Cara menambah provider OpenAI-compatible: `provider_router.upsert_provider(...)`, `upsert_model(...)`, `set_role_route(...)`; belum ada UI/endpoint (Fase 8).

## Belum dikerjakan di Fase 2
* **Pemakaian per model (15.3-f):** `QuotaGuardedAdapter` mencatat tiap panggilan ke `model_usage` (hari UTC x provider x model): satu permintaan per panggilan, token masukan/keluaran/cache dari telemetri, dan biaya daftar-harga = masukan x harga masukan + keluaran x harga keluaran (harga per model di Settings > Models; cache tidak didiskon, jadi angkanya perkiraan atas). Model tanpa harga lengkap mencatat tokennya di `unpriced_tokens` dan tampil "No price" (bukan biaya nol); total biaya hanya menjumlah model berharga dan ditandai tidak lengkap. `provider_usage` tetap total per provider untuk kuota harian. Pane Usage membaca `GET /api/usage`; jatah pembelajaran latar (`learning_quota`, bawaan 20/hari) tampil di pane yang sama.
* **Kompresi hasil tool (15.10-a, `tool_compress.py`, murni):** `compress_result(tool, hasil)` mengecilkan string besar (> 2.000 karakter) pada hasil `search_files`, `list_dir`, `process_manage`, dan tool MCP: kode terminal dan baris progres dibuang (dicari di seluruh teks, bukan hanya awal), baris kosong dirapatkan, baris identik beruntun (≥ 3) menjadi `baris  [xN]`, daftar > 300 baris menjadi awal + akhir + penanda jumlah yang dibuang; diff hanya dirapikan spasinya (isi utuh). TIDAK pernah menyentuh `read_file`/`edit`/`apply_patch`/`run_shell` (teks harus persis; shell sudah lewat `shell_output`)/pencarian web/kalkulator/hasil berkas `output_id`, hasil galat, dan kunci `error`/`source`/`url`/`untrusted_notice`/`output_id`. Selalu salinan (masukan tidak diubah; tanpa penghematan objek yang SAMA dikembalikan), keluaran tidak pernah lebih panjang, dan filter yang gagal dilewati. **Mode bayangan (15.10-b, `tool_compression.py`):** sakelar `off` (bawaan) / `shadow` / `on` di `app_settings` (`PUT /api/usage/compression`; `on` ditolak 400 sampai pemilik memutuskan). Di `shadow`, `gemini_client` memanggil `tool_compression.measure` DUA kali (hasil tool normal dan lanjutan setelah persetujuan) SETELAH part ke model dibuat: hasil dikompres pada salinan hanya untuk menghitung, dicatat ke `tool_compression_stats` dan `model_usage.saved_tokens` (estimasi chars / 4), dan teks yang diterima model identik byte demi byte dengan mode `off` (dibuktikan tes). Pane Usage menampilkan angka per jenis tool, persen terhadap token hasil tool dan total masukan, bagian yang berasal dari memotong daftar (membuang baris) terpisah dari yang tanpa kehilangan, dan anjuran gerbang keputusan (hemat < 10% token hasil tool atau < 3% masukan = kecil). Benchmark offline: `python scripts/manual/compress_benchmark.py`.
* **Label biaya model (15.10-c):** `GET /api/models` menambahkan `cost_label` yang diturunkan dari `input_usd_per_mtok`/`output_usd_per_mtok` (`provider_admin.cost_label`, tanpa kolom): `free` (kedua harga 0), `cheap` (input ≤ $1,00 per juta token; konstanta `CHEAP_INPUT_USD_PER_MTOK`, PLAN §3.4), `paid`, `unpriced` (harga input kosong; TIDAK dianggap gratis), `default` (model provider bawaan tanpa harga). Di Settings > Models & keys label tampil di daftar model dan di tiap entri rute; tombol **Order by cost** di editor rute hanya mengatur ulang draf (termurah dulu, tanpa harga di akhir) dan baru berlaku setelah Save order lewat `PUT /api/roles/{role}`; tidak ada urutan ulang otomatis.
* **Pool kunci (15.3-e, `key_pool.py` + `provider_router.KeyPoolAdapter`):** provider boleh punya kunci utama (`api_key_ref`) dan sampai 7 kunci tambahan (`extra_key_refs`, `env:` atau `secret:`). Tiap panggilan memakai kunci yang tersedia bergiliran (`key_strategy: round_robin`, bawaan) atau, dengan `key_strategy: priority` (15.10-d), selalu mulai dari kunci utama dan hanya memakai berikutnya selagi yang lebih awal cooldown/nonaktif (kembali ke utama begitu ia siap); kunci yang ditolak membuat panggilan yang sama langsung pindah ke kunci berikutnya (hanya sebelum ada keluaran yang terkirim): **429** -> cooldown `Retry-After` atau 60 dtk (maks 1 jam, di memori); **401/402** -> kunci dinonaktifkan (`provider_key_state`) sampai pemilik memperbaikinya, aktif lagi otomatis saat rahasia bernama sama diubah atau lewat `POST /api/providers/{provider_id}/keys/reset`; galat lain tidak mengubah status kunci. Semua kunci cooldown -> galat kuota (429, `retry_after`) yang memicu fallback model seperti biasa; semua nonaktif -> galat permanen yang jelas. Satu kunci = perilaku lama (tanpa status). Permintaan dihitung sekali per panggilan di kuota harian. Nilai kunci tidak pernah masuk DB, log, audit, atau API (hanya referensi dan status). Kunci Gemini tambahan memakai klien SDK sendiri; kunci utama tetap klien global.
* **Model per percakapan (15.3-d):** `conversations.model_override` (diatur `PUT /api/conversations/{conversation_id}/model`, perintah `/model`) memakai `provider_router.apply_conversation_model` pada giliran TEXT: model itu menggantikan model rute tanpa fallback lama dan menang atas peran `agent_step`/`vision`. Diabaikan (kembali ke rute otomatis) bila model sudah dihapus atau providernya dimatikan, atau bila giliran bergambar dan kapabilitas model menyatakan `vision: false`. Mengganti model mereset cache prompt (cache terikat model); API melaporkan `cache_reset` dan UI memberi peringatan. Pilihan hanya berlaku untuk percakapan itu.
* **Caching prompt (15.3-b):** `build_prompt` menyisipkan `CACHE_BOUNDARY` (`providers/common.py`) di akhir awalan stabil (15.3-a). Adapter Anthropic memecah `system` menjadi dua blok dan memasang `cache_control: ephemeral` pada blok stabil (mencakup tools + system) dan pada blok terakhir percakapan (maks 2 titik; batas 4); adapter OpenAI-compatible memasang hal yang sama hanya untuk model `anthropic/...` (OpenRouter) dan mengandalkan cache otomatis provider lain; adapter Gemini menghapus penanda (implicit caching Gemini bekerja otomatis pada awalan stabil; explicit caching ditunda sampai uji live menunjukkan implicit tidak cukup). `AI_PROMPT_CACHE=off` mematikan. Telemetri: `input_tokens` = total masukan (termasuk token cache), `cached_tokens` (dibaca dari cache), `cache_write_tokens` (ditulis), dijumlahkan per provider dan hari di `provider_usage` (`provider_router.cache_usage_today`).
* Pemilihan model default tetap `model_registry`/`router.py` (Gemini). Override opt-in: giliran bergambar lebih dulu memakai peran `vision` (15.2-b) bila `role_routes` memilikinya; selain itu bila `role_routes` berisi peran `agent_step`, `provider_router.apply_role_override` mengganti model utama/fallback giliran TEXT (dipasang di `chat_pipeline/stream_response.py`).
* Kapabilitas khusus Gemini tetap langsung ke SDK: unggah file (`chat_pipeline/files.py` memakai `gemini_client.client`; `app_state.py` sudah dihapus), gambar dan TTS.
* Rahasia hanya `env:`; `safeStorage` menyusul di Fase 8.
* Uji nyata Groq dan Gemini (butuh kunci API milik pemilik).

## API pengelolaan (Fase 8-API-2)

`/api/providers*`, `/api/models*`, `/api/roles*` (lihat [api-endpoints.md](api-endpoints.md)) membungkus `provider_admin.py`: validasi id/URL/`api_key_ref` (hanya `env:NAMA` atau `secret:nama`, nilai kunci tidak pernah disimpan atau dikembalikan; `has_key` menunjukkan ada/tidak), provider bawaan `gemini` tidak dapat dihapus, dan tiap perubahan dicatat di `audit_log`. Perubahan berlaku langsung (adapter dibangun segar per panggilan; cache rute peran dibatalkan).
