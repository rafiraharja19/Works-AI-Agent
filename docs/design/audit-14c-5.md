# Audit mini 14c-5 (AS-41 Retry per langkah)

Tanggal 2026-11-18. Sumber: kode di `main` (7b1b7e4e). Hasil: **berhenti dan tanya pemilik** (lihat "Keputusan yang dibutuhkan").

## 1. Bagaimana loop menjalankan langkah tool
- `gemini_client._agentic_loop` (sekitar baris 783-1076) adalah generator satu-lintasan: stream model → kumpulkan `function_calls` → untuk tiap panggilan yield `__tool_call__`, jalankan `tool_dispatcher` lewat `tool_output.call`, yield `__tool_result__`, tambahkan `tool_result_part` ke `response_parts`, lalu `messages.append(user, response_parts)` dan putar lagi.
- Keadaan loop (`messages`, `staged_operations`, `recovery`) hidup di memori generator. Satu-satunya saat keadaan disimpan adalah jeda (`__paused__`): `resumable_state` (isi `messages` penuh, model, system prompt, `approval` dengan `call_id`/`slot`/`results`) masuk tabel `pending_tool_calls` (`pending_tool_calls.py`). Resume (`resume_agentic_stream`) hanya melanjutkan dari jeda itu.
- Galat tool **tidak menghentikan loop**: hasilnya (`{"error": ...}`) dimasukkan ke `response_parts` dan model memutuskan langkah berikut. Saat giliran selesai, model sudah menjawab dengan galat itu di konteksnya.

## 2. Di mana galat langkah disimpan
- `ActivityTracker` (`tool_activity.py`) mengubah item menjadi frame `tool_activity`; `result()` mengisi `status="error"`, `error_code`, `exit_code`, `result_preview` (≤ 2 KB, tersamar), `duration_ms`.
- Daftar akhir disimpan di `messages.tool_activity` (JSON, migrasi 0065) oleh `chat_pipeline/finalize.py`.
- **Argumen penuh tidak disimpan.** Item hanya membawa `input_summary` (≤ 400 karakter, rahasia tersamar), `target` (≤ 300) dan `summary`. Argumen utuh (isi `write_file`, `changes` edit, `secrets` shell, `arguments` MCP) hanya ada di memori loop dan di `resumable_state` saat jeda. Tidak ada checkpoint per langkah di mana pun.

## 3. Bagaimana kartu galat dirender
- `components/activity/activity-group.tsx` (baris header + status) dan `activity-cards.tsx` (`ActivityCardBody`: Shell/Edit/Search/MCP/Generic). Galat tetap terbuka (K12), preview 4 baris untuk shell galat. Tidak ada tombol aksi di kartu aktivitas. Retry yang ada sekarang hanya per giliran (`retryChatMessage` di `chat-store.ts`, tombol di `chat-actions.tsx`) dan Retry jawaban kartu (14b.16).

## 4. Izin dan tier untuk satu panggilan
- Tier tetap per tool: `TIERS[tool]` (`permissions.py`, `tools_local.py`). `request_approval` (tools_local.py:686) memutuskan tiap panggilan: `decide(tier, channel)` → `approval_policy.evaluate` (blocklist, aturan tolak/izinkan, izin sesi) → pengetatan (secrets, tainted, subagent, WhatsApp, hook) → smart approval → mode Auto → amplop job → kalau tidak lolos, kartu (`__approval__`).
- Izin "Allow once" **habis dipakai** (`run_approval` → `_execute_approved`); "Allow for this chat" disimpan di memori proses (`remember_session`, hilang saat aplikasi ditutup); aturan Approvals bersifat tetap. Kartu punya masa berlaku (`approval_policy.timeout_seconds`), kini disapu proaktif (14c-4).
- Jadi "izin yang sama" untuk retry tidak bisa berarti memakai ulang keputusan lama: yang bisa dipakai ulang hanya tool + argumen + tier. Keputusan harus dievaluasi ulang lewat `request_approval` (aturan sama/izin sesi masih berlaku → langsung jalan; "Allow once" → kartu baru). Tier tidak bisa naik karena `TIERS[tool]` tetap.

## 5. Bisakah loop model dilanjutkan dari checkpoint satu langkah tanpa mengubah arsitektur?
**Tidak.** Melanjutkan loop dari langkah ke-k butuh `messages` utuh sampai langkah itu (+ model, system prompt, fallback, `ask_round`, `staged_operations`) disimpan **tiap langkah**, bukan hanya saat jeda. Itu data besar yang memuat isi percakapan dan hasil tool (rahasia tersamar hanya pada preview). Jalur resume yang ada (`resume_agentic_stream`, `pending_tool_calls`, lease, receipt) dirancang untuk satu jeda, bukan checkpoint ber-cabang. Ini perubahan arsitektur (rencana §5 menyuruh berhenti dan melapor).

## 6. Yang bisa dibangun tanpa mengubah loop (opsi)
Dua hal selalu dibutuhkan oleh opsi apa pun yang menjalankan ulang satu langkah: (a) **menyimpan argumen penuh per langkah** (tidak ada sekarang) dan (b) **titik masuk baru** untuk menjalankan ulang satu tool lewat `request_approval`.

- **Opsi A (disarankan): Retry hanya menjalankan ulang tool, tanpa memutar ulang model.** Endpoint baru `POST /api/tool-steps/{id}/retry`: baca checkpoint (tool, args, tier), tolak bila tool CLI/bukan-langkah-lokal, bila tier berbeda dari `TIERS[tool]`, atau bila langkah sudah pernah di-retry berhasil (idempoten lewat klaim), lalu `request_approval` ulang: jalan langsung bila aturan/izin sesi masih ada, kalau tidak muncul kartu izin baru (kadaluarsa/ditolak tidak lolos diam-diam). Hasil menimpa item aktivitas di tempat (status, preview, durasi, penanda `retried`). Jawaban model yang sudah ditulis **tidak berubah** (UI menampilkan baris kecil "Re-ran this step; the answer above was written before it" agar tidak menyesatkan). Butuh **migrasi 0077** `tool_checkpoints(id, conversation_id, message_id, call_id, tool, args_json, tier, attempts, created_at)` dengan retensi (mis. 7 hari) dan `args_json` tanpa nilai `secrets`.
- **Opsi B: A + lanjutkan model.** Setelah retry sukses, kirim hasilnya sebagai giliran lanjutan agar model memperbarui jawaban. Butuh juga menyimpan `messages` per giliran atau membangun ulang konteks dari riwayat; menyentuh jalur stream/finalize/tree (cabang pesan). Perubahan arsitektur sedang-besar; di luar S-h.
- **Opsi C: Tunda 14c-5.** Retry tetap per giliran seperti sekarang; AS-41 dihapus dari 14c (rencana 14b sudah mencatat "loop tidak mendukung").

## Keputusan yang dibutuhkan dari pemilik
1. Opsi A, B, atau C?
2. Bila A: setuju migrasi 0077 `tool_checkpoints` (menyimpan argumen penuh, tanpa `secrets`, retensi 7 hari)? Alternatif tanpa migrasi (mengisi `args` ke JSON `messages.tool_activity`) ditolak karena argumen utuh (isi file, edit) ikut terkirim ke UI di tiap frame dan membengkakkan pesan.
3. Bila A: letak dan teks tombol (keputusan visual, belum ditanyakan): rekomendasi tombol `secondary` kecil "Retry" di baris kaki kartu galat (sebelah "Show all N lines"), disabled "Retrying…" saat berjalan. Alternatif: ikon `RotateCcw` di kanan header baris.

## Keputusan pemilik (2026-11-18, lewat main chat)
- **Opsi A.** Retry hanya menjalankan ulang tool lewat endpoint baru; hasil menimpa kartu di tempat; jawaban model tidak diubah; ada baris kecil penjelas ("Re-ran this step. The answer above was written before it.").
- **Migrasi 0077 `tool_checkpoints`** (argumen penuh tanpa `secrets`, retensi 7 hari).
- **Tombol:** secondary "Retry" di baris kaki kartu galat.
- Retry wajib lewat `request_approval` lagi; tier tetap.

## Realisasi
- Checkpoint dicatat saat hasil langkah berupa galat (`ResponseFinalizer`, juga jalur resume setelah kartu izin) hanya untuk tool lokal (`store.tool_checkpoints.RETRYABLE`), tanpa `secrets`, dan bukan penolakan (`denied_by_*`, `blocked_by_*`, `approval_expired`, dll.). Mesin CLI (coding_agent), MCP, delegate tidak ikut. Kolom `tainted` menyimpan taint giliran asal sehingga retry tidak lebih longgar dari giliran aslinya; kanal asal ikut dipulihkan.
- `POST /api/conversations/{id}/tool-steps/{call_id}/retry` (`tool_retry.retry`): klaim atomik `failed` -> `retrying` -> `done`/`failed`; retry ganda sesudah berhasil mengembalikan hasil tersimpan; tingkat dicek sama dengan `TIERS[tool]`; dispatcher chat (dengan hook) yang dipakai.
- **Konsekuensi untuk pemilik:** "Allow once" habis dipakai, jadi Retry langkah yang disetujui sekali pakai ditolak dengan pesan "needs your approval again" (tidak ada kartu di luar loop). Retry langsung jalan hanya bila aturan Approvals atau "Allow for this chat" masih berlaku. Bila ini terlalu membatasi, langkah berikutnya adalah kartu izin inline untuk retry (butuh keputusan terpisah).
