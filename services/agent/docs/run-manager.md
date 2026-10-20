# Run Manager dan channel layer (Fase 3)

Sebelum Fase 3 loop agent hidup di dalam generator SSE milik response HTTP, jadi klien yang putus membatalkan giliran.
Sekarang tugas berjalan di `run_manager.RunManager`; response HTTP hanya **berlangganan** log event tugas itu.

```
POST /api/chat/stream ─► _prepare_chat_stream ─► ChannelLayer.start_chat ─► RunManager.start ─► Task: _drive(generator)
                                                                                      │ tiap frame
                                         subscribe(run_id, Last-Event-ID) ◄── log event (memori + agent_events)
```

## Perilaku
| Hal | Perilaku |
|---|---|
| Klien putus | Tugas jalan terus. Sambung lagi: `GET /api/tasks/{id}/events` dengan `Last-Event-ID: <seq>` (atau `?after=`); frame sesudah id itu dikirim, tanpa hilang atau ganda |
| ID tugas | Header respons `X-Task-Id` pada `POST /api/chat/stream` dan `POST /api/chat/ask-user-response` |
| Format event | Frame SSE lama tidak berubah; tiap frame diberi baris `id: <seq>` (seq 1.. per tugas). Frame status tugas baru: `{"type":"task_status","status":...}` |
| Stop | `POST /api/tasks/{id}/stop` membatalkan generator (cleanup lama tetap jalan: `telemetry.mark_cancelled`, `finally`), status `cancelled` |
| Anggaran | Waktu: `AGENT_TASK_MAX_SECONDS` (default 900) → `budget_exceeded`. Langkah tool: `AGENT_MAX_TOOL_STEPS` (default 4) → jawaban akhir dipaksa. Anggaran token per tugas belum ada (kuota harian per provider ada di `provider_router`) |
| Incognito / side chat | `persistent=False`: hanya di memori, tidak pernah menyentuh SQLite |
| Restart backend | Tugas `running` dari proses lama ditandai `interrupted` saat start; langganan ke tugas itu memutar ulang event tersimpan lalu satu frame `task_status: interrupted`. Generator tidak dapat dilanjutkan; pesan pengguna sudah tersimpan, jawaban diulang lewat "regenerate" |
| Retensi | Log tugas selesai dibuang setelah `AGENT_TASK_RETENTION_DAYS` (7); tugas selesai tetap dapat diikuti dari memori `AGENT_RUN_KEEP_SECONDS` (600) |
| I/O log | Satu thread tetap (`run-io`) untuk semua tulis log; event ditulis berkelompok tiap 0,5 dtk dan saat tugas selesai |

Status `agent_tasks.status`: `running`, `completed`, `failed`, `cancelled`, `interrupted`, `budget_exceeded`.

## Channel layer (`channels.py`)
Kanal tidak menyentuh pipeline langsung; mereka memakai `ChannelLayer`:

| Metode | Fungsi |
|---|---|
| `receive_message(principal, text, files, conversation_id, incognito)` | Mulai giliran dari kanal mana pun tanpa HTTP, mengembalikan `Run` |
| `start_chat(principal, prepared)` / `start_resume(principal, pending, answers, protocol)` | Dipakai router desktop setelah persiapan |
| `subscribe(run_id, after)` / `stop(run_id)` | Ikuti log / hentikan |
| `pending_approval(conversation_id)` / `answer_approval(principal, pending_id, answers)` | Persetujuan (`ask_user_question`) yang bisa dijawab dari kanal mana pun; memakai ulang `pending_tool_calls` |

`Principal(channel, id)`; kanal dikenal: `desktop` (HTTP/SSE, dipakai sekarang), `web-remote` dan `telegram` (Fase 10).

## Klien uji
`python scripts/works_cli.py chat "halo"` (lihat `--help`): mengirim pesan, mencetak event, menyimpan `X-Task-Id`, dan bisa menyambung ulang
(`events <task_id> --after N`), menghentikan (`stop <task_id>`), serta mendaftar tugas (`tasks`). Token dari `WORKS_API_TOKEN`, alamat dari `WORKS_URL` (default `http://127.0.0.1:8000`).

## Batas yang diketahui
* Generator yang berhenti karena restart tidak dilanjutkan otomatis.
* Tugas non-chat (riset) tetap memakai `research/` (lease + checkpoint) dan belum lewat Run Manager.
* Persetujuan tindakan staged (`/api/chat/action-response`) masih endpoint sendiri; `request_approval` kanal lain menyusul di Fase 4.
