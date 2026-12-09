# Fase 30.8a — Backend Pin catatan Explain

Branch `fase-30-8a-pin-backend`. Keputusan 1 (30.8): Pin = bendera `pinned` di backend.

- **Tanpa migrasi skema.** Catatan Explain disimpan sebagai daftar JSON per pesan (`message_explain_notes.notes`), jadi `pinned` per catatan hidup di JSON catatan (bukan kolom tabel; kolom per pesan tidak bisa membedakan catatan). Data lama dibaca `pinned: false` lewat `normalize_note`. Karena itu PR ini tidak mengubah skema.
- Kontrak: `PATCH /api/messages/{message_id}/explain-notes/{note_id}` body `{"pinned": bool}` (StrictBool, `extra=forbid`) -> 200 catatan terbarui; 404 `explain_note_not_found`; 422 bila body salah.
- `pinned` ikut payload GET/create/again; `again` mempertahankan `pinned` (versi baru, bendera tetap).
- Tidak masuk allowlist `remote_access.py` (DELETE catatan pun tidak; pola yang ada hanya GET/POST).
- Ekspor tidak berubah (keputusan 12): tidak ada kode ekspor yang membaca catatan.
- Berkas: `explain_notes.py`, `store/chat_data.py`, `routers/conversations.py`, `test_chat_data_extras.py`, `test_route_inventory.py` (+ hash kontrak), `docs/api-endpoints.md`.
