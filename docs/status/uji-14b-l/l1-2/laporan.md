# L1.2 Keadaan sesi dari server (N14b-5)

Endpoint: `GET /api/conversations/{id}/session-state` (`services/agent/routers/session_state.py`). Rencana menulis `{id}`; brief menulis `l1-2` (salah ketik).
Tanpa migrasi. Tanpa uji Electron. 404 `conversation_not_found` bila percakapan tidak ada.

## Peta lima data
| Data | Sumber di server | Di endpoint | Catatan |
|---|---|---|---|
| Subagen | `subagent_runs.conversation_id` | `subagents`: id, parent_task_id, profile, status, instruction, tokens, error, waktu (maks 200) | Log per run tetap lewat `GET /api/subagents/runs/{id}/events` (0067). |
| Tugas latar | `background_runs.source_conversation_id` | `background`: bidang publik sama dengan `GET /api/background` (maks 50) | `conversation_id` tabel = percakapan hasil, bukan asal; tidak dipakai. |
| Todos | `todo_lists` | `todos`: items, updated_at | Sama dengan `GET .../todo`. |
| Goal | `conversation_goals` | `goal`: bidang publik sama dengan `GET .../goal`, atau `null` | |
| Preferensi tersimpan | `account_preferences.source_conversation_id` | `saved_preferences`: key, label, value, version, message_id, updated_at | **Sebagian.** Lihat usulan skema. |

## Titik berhenti: usulan skema (butuh keputusan pemilik + nomor migrasi dari main chat)
Tombol **Undo** preferensi butuh `previous_value` dan `version` lama (`POST /preferences/{key}/undo`). `previous_value` hanya ada di frame SSE `preference_saved`; `account_preferences` hanya menyimpan nilai terkini. Setelah muat ulang, baris "Saved preference" bisa dipulihkan, tapi Undo tidak. Selain itu, bila kunci yang sama disimpan di percakapan lain, baris ini pindah ke percakapan terakhir (satu baris per kunci).
Usulan: tabel `account_preference_events(id, preference_key, previous_value, new_value, version, conversation_id, message_id, created_at)` diisi di `AccountMemory.auto_save`; `saved_preferences` dibaca dari tabel ini per percakapan. Tidak dikerjakan di PR ini.
Batas lain (bukan di server): `goal` hanya keadaan terkini; pembatas goal per giliran tidak tersimpan.

## Tes
`test_session_state.py` (404, kosong, data terpulihkan dan terpisah per percakapan). `test_route_inventory.py` (hash + operasi) dan `docs/api-endpoints.md`, `docs/code-map.md` diperbarui. Suite offline penuh: 5091 tes, 0 gagal.
