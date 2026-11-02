# 💬 Siklus Hidup Percakapan & Pesan Works

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

## Phase 292 — pohon cabang

Perbaikan R10 (2026-10-12): setelah penyalinan jalur fork dan CAS leaf selesai, `fork_conversation_from_message` memanggil `touch_conversation` untuk mengisi `last_message_at`. Tanpa langkah ini, frontend `getLatestConversation` mengabaikan fork saat reload, termasuk saat fork mempunyai kartu klarifikasi pending. Fork baru kini tercatat sebagai percakapan terbaru; isi sumber dan cabang lain tidak disalin.

```mermaid
flowchart LR
  A[Verifikasi ownership dan jalur sumber] --> B[Salin pesan dan remap parent]
  B --> C[CAS active leaf fork]
  C --> D[Catat last_message_at fork]
  D --> E[Reload memilih fork terbaru dan memulihkan kartu pending]
```

Saat `AI_CONVERSATION_TREE` siap, `messages.parent_id` membentuk pohon per percakapan, sementara `conversations.active_leaf_id` menunjuk daun yang dipakai UI dan konteks. Pesan baru membekukan parent di awal giliran; `advance_active_leaf` memakai compare-and-set agar stream cabang lama yang selesai terlambat tidak merebut cabang yang sudah dipilih pengguna. Resume `ask_user_question` menyimpan parent tersebut pada state jeda.

```mermaid
flowchart LR
  P[Pesan pengguna] --> A1[Jawaban lama]
  P --> A2[Regenerate]
  P0[Edit sibling] --> A3[Jawaban edit]
  A2 --> L[active_leaf_id]
  L --> C[Konteks jalur akar ke daun]
```

Fork menyalin payload pesan pada jalur (artifact, segment, web source, versi protokol, metadata lampiran) ke ID baru. Blob Storage tidak disalin dan baris `chat_files` tidak direferensikan ulang, karena lifecycle/retensi 7 hari percakapan asal dapat menghapus blob tersebut; fork dengan lampiran kedaluwarsa atau asal terhapus tidak menjanjikan berkas tetap tersedia.

Memori file (`chat_file_memory.list_conversation_files`) dalam mode pohon hanya memuat `chat_files` yang `message_id`-nya ada di jalur AKTIF saat request dimulai. Batasan yang diterima (audit Claude 292): pada `regenerate_of`/`edit_of` daftar file tetap mengikuti jalur aktif itu, bukan titik konteks cabang; file tanpa `message_id` (unggahan lama yang belum tertaut) tidak ikut.

> Untuk pemilihan riwayat/konteks per-turn (dulu bernama "context management"), lihat `Docs/context-manager.md` -- sistem lama yang didokumentasikan di sini sebelumnya (follow-up detection, topic scoring) sudah tidak ada. Dokumen ini fokus ke siklus hidup objek `conversations`/`messages` itu sendiri di Supabase, bukan cara memilih konteksnya.

## Membuat / Melanjutkan Percakapan

`conversations.py: get_or_create_conversation(conversation_id)`:
- `conversation_id` dikirim & ada → ambil row (`id, running_summary, title`)
- `conversation_id` tidak ada / kosong → `INSERT` baris baru (kolom default)
- `conversation_id` dikirim tapi TIDAK ditemukan/bukan milik user → `HTTPException(404)`

## Mode Incognito -- percakapan yang TIDAK PERNAH disimpan

`incognito=true` di `POST /api/chat/stream`: `conversation = {"id": None, "running_summary": None}`, TIDAK ada baca/tulis `conversations`/`messages` sama sekali. Riwayat dipakai dari `client_history` (dikirim klien sendiri, format `[{role, text}]`, mirip kontrak lama) -- **satu-satunya kasus** klien boleh mengirim history dari body request; mode non-incognito selalu baca ulang dari Supabase.

Keterbatasan disengaja: kalau model mengusulkan `ActionArtifact` (staged create/update/complete/delete reminder) dalam sesi incognito, artifact-nya tetap dikirim ke user tapi TIDAK BISA di-approve lewat `/api/chat/action-response` -- endpoint itu butuh `message_id` nyata dari baris `messages` tersimpan, yang sengaja tidak ada di mode ini.

## Menyimpan Satu Turn

Per turn non-incognito: `insert_message(role="user", content=message)` SEBELUM generation mulai, lalu setelah generation selesai `insert_message(role="assistant", content=clean_message, model, route, stages, artifacts, sources)` + `touch_conversation()` (update `last_message_at`).

## Auto-Title

Setelah turn PERTAMA (`len(history) == 0`) di percakapan yang belum punya `title`: `_maybe_generate_title()` memanggil `generate()` (bukan `generate_agentic_stream`) dengan model peran `light` di registry (urutan peran = cadangan; bawaan `gemini-3.5-flash-lite` bila kosong), temperature 0.3, prompt Inggris "short title, max 6 words, same language as the user's message". Keluaran kosong, lebih dari 80 karakter, atau berawal permintaan maaf/penolakan ditolak. Gagal atau ditolak = judul cadangan (14b.B1d): kanal jauh `{Kanal} · {pengirim} · {tanggal}`, desktop enam kata pertama pesan; judul yang sudah diisi pengguna selagi menunggu tidak ditimpa. Best-effort -- exception di-catch dan cuma di-log (`AUTO-TITLE WARNING`), tidak pernah menggagalkan response ke user.

## `POST /api/chat/action-response` -- eksekusi keputusan atas `ActionArtifact`

Alur (`get_owned_message()` → cari operasi → eksekusi):

```mermaid
sequenceDiagram
    participant FE
    participant API as /api/chat/action-response
    participant DB as Supabase
    FE->>API: {conversation_id, message_id, decisions:[{id, decision, payload_override?}]}
    API->>DB: get_owned_message() -- pastikan message milik user & punya artifact type=action
    API->>API: cocokkan tiap decision ke operations_by_id
    alt decision = reject
        API->>API: results += {status: rejected}
    else decision = approve
        API->>API: merge payload_override (jika ada)
        API->>API: tools_reminders.apply_operation(user_id, operation) -- MUTASI DB SEKARANG
        API->>API: results += {status: applied|failed}
    end
    API->>DB: insert_message(role=assistant, content=ringkasan) + touch_conversation
    API-->>FE: {results, summary}
```

Penting: endpoint ini **tidak memanggil Gemini sama sekali** ("Eksekusi keputusan user atas artifact action tanpa memanggil Gemini" -- docstring). Operasi yang di-staging tool-calling (lihat `Docs/architecture.md`) baru benar-benar memutasi `personal_reminders` DI SINI, bukan saat tool dipanggil model.

## `POST /api/reminders/quick-create` -- jalur pintas di luar chat

Dipicu tombol UI (mis. "Simpan sebagai tugas" di artifact carousel), BUKAN dari proposal AI. Langsung panggil `tools_reminders.apply_operation()` dengan `kind="create"` -- tidak ada tahap approval karena tidak ada proposal yang perlu disetujui (user sendiri yang memicu).

---

*Ditulis ulang total per audit dokumentasi 2026-09-14 dengan fokus berbeda dari versi lama -- versi lama membahas context scoring (kini di `Docs/context-manager.md`); dokumen ini membahas siklus hidup `conversations`/`messages` dan alur approval action yang sebelumnya sama sekali tidak terdokumentasi.*

> **Phase 5 (2026-09-25):** `RouteResult` membawa `task_class`, `response_profile`, `max_output_tokens`, dan `fallback_model`; state jeda `ask_user_question` (`resumable_state`) menyimpan `fallback_model`. Lihat `Docs/routing.md`.

## Ketahanan penulisan status (Phase 285b)
`conversation_status.set_ai_status` mengulang SATU kali (jeda 0,25 dtk) bila galatnya `httpx.TransportError` (mis. `ReadError` ketika Supabase memutus koneksi keep-alive); penulisan idempoten. Galat lain tidak diulang. Gagal dua kali tetap lunak (log `gagal menulis status …: Tipe`, maksimal satu baris per menit) dan status `generating` yang tersisa disapu `reset_stale_ai_status` setelah `AI_STATUS_STALE_MINUTES` (15). Latar: log produksi 2026-10-08 menunjukkan `ReadError` bersamaan pada penulisan status dan pembaruan ringkasan.

## Phase 282-FE2 — restore ask_user terikat cabang

Discovery read-only hanya mengembalikan whitelist kartu yang checkpoint-nya masih cocok dengan owned conversation dan path aktif. Model state tetap privat. Lease running aktif tidak bisa menjadi kartu kedua; running kedaluwarsa dapat dipulihkan dan tetap perlu klaim atomik saat resume. Pertanyaan malformed disembunyikan setelah sanitasi/validasi shape. Tidak ada penulisan pending/status/kuota atau provider saat discovery.

~~~mermaid
sequenceDiagram
  participant FE
  participant API as chat_resume
  participant DB as Supabase
  FE->>API: GET pending-question + Bearer
  API->>DB: owned conversation + active leaf
  API->>DB: pending WHERE user_id AND conversation_id
  API->>DB: active path
  API-->>FE: whitelist safe card atau null
  FE->>API: POST ask-user-response
  API->>DB: load owned pending + conversation + active path
  alt parent/leaf cocok dan tree siap
    API->>DB: quota lalu claim lease
    API-->>FE: resume SSE existing
  else cabang berubah
    API-->>FE: 409 pending_branch_changed tanpa klaim
  end
~~~

Validasi adalah pembacaan terpisah, bukan transaksi dengan klaim atau perubahan cabang. Jika pengguna pindah cabang setelah validasi/klaim, hasil tetap disimpan pada parent checkpoint; CAS advance_active_leaf existing mencegah stream terlambat merebut cabang baru. Tidak ada schema/RPC baru. Legacy/incognito tidak ditambahkan discovery baru.

Claim tree juga menyertakan filter atomik conversation_id serta state->>tree_parent_id dan state->>tree_expected_leaf_id (UPDATE lease maupun fallback DELETE). Upsert checkpoint pada binding lain antara load dan claim tidak tersentuh; helper mendeteksi perbedaan dan mengembalikan409 pending_branch_changed tanpa release/delete checkpoint baru. Pembacaan cabang dan klaim tetap bukan satu transaksi; CAS finalisasi existing melindungi perpindahan cabang setelah validasi.

Batas checkpoint: filter klaim membandingkan conversation/parent/expected leaf, bukan revision atau seluruh contents. Upsert yang mengganti state/questions pada binding parent/leaf yang sama belum memiliki generation-CAS; alur existing tetap menggunakan state yang divalidasi saat load. Guarantee phase ini adalah menolak binding cabang berbeda, bukan revision checkpoint penuh. Schema/revision token dan pemulihan checkpoint legacy-delete berada di luar scope; perlu audit sebelum mengklaim jaminan generation-CAS produksi.

## R02 — generation checkpoint dan finalisasi atomik

Setiap checkpoint `ask_user_question` baru mempunyai `pending_id` UUID baru. ID ini tetap menjadi identitas publik kartu, sehingga kartu lama tidak dapat melanjutkan generation yang telah diganti. Empat RPC khusus `service_role` menggantikan mutasi tabel lama: `pending_tool_call_replace`, `pending_tool_call_claim`, `pending_tool_call_release`, dan `pending_tool_call_finalize`. Tidak ada fallback DELETE/upsert legacy bila RPC tidak tersedia; backend mengembalikan `503 pending_resume_generation_unavailable`.

`claim` mengunci `conversations` lalu `pending_tool_calls`, memeriksa pemilik, generation, parent/leaf dan lease, lalu membuat `attempt_id`. `replace`, `release`, dan `finalize` memakai urutan kunci yang sama. Re-pause hanya menerima generation dan attempt yang sedang berjalan, lalu merotasi `pending_id`; attempt lama tidak dapat melepas atau menyelesaikan generation baru. Finalisasi melakukan insert pesan asisten, CAS `active_leaf_id`, receipt, penghapusan checkpoint, dan status conversation dalam satu transaksi. Retry setelah commit membaca receipt yang sama dan tidak memanggil provider lagi.

```mermaid
sequenceDiagram
  participant C as Kartu FE (pending_id)
  participant B as Backend
  participant D as RPC service_role
  C->>B: jawab pending_id
  B->>D: claim(owner, conversation, generation, leaf)
  D-->>B: attempt_id atau receipt/running/branch_changed
  alt jawaban selesai
    B->>D: finalize(message, leaf CAS, receipt, attempt)
    D-->>B: receipt kanonik
    B-->>C: done
  else pause lagi
    B->>D: replace(generation, attempt)
    D-->>C: pending_id baru
  else gagal sebelum finalisasi
    B->>D: release(generation, attempt)
  end
```

## Outline saat pause/resume (Phase 281C-BE)


Normal menyimpan `response_outline` publik yang sudah divalidasi pada `resumable_state` ketika ask_user_question menjeda giliran. Resume tidak memanggil planner ulang: metadata divalidasi terhadap katalog statis, lalu dikirim maksimal sekali sebelum content bila flag aktif dan cohort nonlegacy. Re-pause membawa metadata bersih yang sama; checkpoint lama/malformed/flag-off tidak direkonstruksi. Metadata tidak menjadi kolom/payload messages atau bagian content. Klaim lease, filter pemilik, pengikat cabang dan release/complete checkpoint Phase 282-FE2 tetap existing. Keterbatasan generation/revision CAS same-binding tetap belum terselesaikan.

```mermaid
flowchart LR
  N[Normal: metadata safe] --> P[Pause checkpoint privat]
  P --> V[Resume: validate_outline + rollout flag]
  V -- valid --> E[Emit sebelum token/segment]
  V -- invalid/off --> S[Skip metadata]
  E --> R[Re-pause copy metadata clean]
  E --> M[Persist jawaban tanpa outline]
  S --> M
```
