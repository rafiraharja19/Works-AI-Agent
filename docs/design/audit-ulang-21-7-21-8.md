# Audit ulang hasil 21.7 dan 21.8 (Opus, 2026-11-01)

Permintaan pemilik: audit pekerjaan 21.7 dan 21.8, catat kesalahan, dan jadikan catatan ini fase perbaikan berikutnya (21.9). Belum ada kode yang diubah oleh audit ini.

## Cakupan dan cara

- PR yang diperiksa (semua sudah di-merge ke `main`, `a21932f`): #177, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189 (21.7-1 sampai 21.7-10) dan #191 (21.8). #190 hanya dokumen.
- Diff kode tanpa tes dan dokumen dibaca baris per baris (±3.100 baris). Setiap dugaan ditelusuri ke pemanggil dan jalur data di `main`; status di tabel menyebut apa yang sudah dibuktikan dari kode dan apa yang masih perlu probe.
- Tidak termasuk: evaluasi kualitas jawaban langsung (FINAL_EVALUATION, tetap di verifikasi rilis), UI di luar teks yang diubah 21.7/21.8, perilaku live WhatsApp (butuh nomor kedua).

## Temuan

Tingkat: **Sedang** = perilaku salah yang terlihat pengguna atau jaminan keamanan yang tertulis tetapi tidak ditegakkan; **Rendah** = kasus tepi, pesan menyesatkan, atau celah kecil.

| ID | Tingkat | Asal | Temuan | Bukti | Status |
|---|---|---|---|---|---|
| R-01 | Sedang (keamanan) | 21.8 | Shell dari WhatsApp tidak selalu lewat kartu. `permissions.decide` kini `ASK` untuk WhatsApp, lalu `tools_local.request_approval` menerapkan aturan **izinkan** milik pemilik (`approval_policy.evaluate`) dan **persetujuan pintar** (`smart_approval.SMART_TOOLS` memuat `run_shell`). Perintah yang cocok dengan aturan izinkan, atau yang dinilai berisiko rendah saat persetujuan pintar menyala, berjalan dari WhatsApp tanpa kartu. Ini bertentangan dengan keputusan pemilik ("lewat kartu persetujuan per aksi") dan dengan teks yang ditulis 21.8 di `tools_capabilities.RULES`, kartu Settings WhatsApp, `remote.md`, dan dokumen rencana. | `tools_local.py` `request_approval` (urutan: decide, evaluate, allow/session, smart); `approval_policy.evaluate` tidak melihat kanal | Terbukti dari kode |
| R-02 | Sedang | 21.7-10 | Rujukan `local://` sampai ke Gemini. Bila unggahan ke Gemini Files gagal (gangguan sesaat, kuota) untuk gambar/PDF/teks, `_upload_or_local_ref` mengembalikan `local://…`. Rujukan itu ikut `file_refs`; `providers/messages.py` membuat `file_part(ref.uri)` dan `providers/gemini.py` memanggil `types.Part.from_uri(file_uri="local://…")`. Saat model giliran itu Gemini (bawaan), API menolak dan pengguna mendapat galat provider umum, padahal sebelumnya mendapat 502 yang jelas ("Could not upload the file"). Isi berkas sebenarnya masih ada di memori (`_local_files`). | `chat_pipeline/files.py` `_upload_or_local_ref`; `providers/messages.py:110`; `providers/gemini.py:52` | Terbukti dari kode; perlu satu tes adapter Gemini |
| R-03 | Sedang | 21.7-4 (E-17) | Tombol "Read aloud" gagal untuk jawaban panjang. `TtsRequest.text` dibatasi `max_length=5000`, sedangkan UI mengirim seluruh teks pesan (`chat-actions.tsx` `speak` -> `fetchTtsAudio(plainCalcText(text))`, tanpa pemotongan). Jawaban di atas 5.000 karakter, yang umum untuk penjelasan mendalam, kini mendapat 422 dan toast "TTS failed". | `schemas.py` `TtsRequest`; `apps/ui/src/components/chat-actions.tsx` | Terbukti dari kode |
| R-04 | Rendah | 21.7-1 (A-L2-05) | `/compact` bisa diam-diam tidak bekerja. Penjaga `_refreshing` membuat `refresh_summary` mengembalikan `None` bila ringkasan latar sedang dibuat untuk percakapan yang sama; `compaction.run` menerjemahkan `None` menjadi `reason: "nothing_to_compact"`. Permintaan eksplisit pengguna dijawab "tidak ada yang perlu dipadatkan", padahal sebenarnya sedang sibuk. | `conversation_summary.refresh_summary`; `compaction.py` | Terbukti dari kode |
| R-05 | Rendah | 21.7-9 (AB-11-05) | Pemulihan backup ZIP bisa meninggalkan database dan `files/` tidak serasi. Urutannya: ekstrak ke folder tahap, `restore_database` (database sudah diganti), baru `_swap_files_dir`. Di Windows `os.replace` folder gagal bila ada berkas di dalamnya yang sedang terbuka (mis. pratinjau lampiran); database sudah baru tetapi berkas masih lama. Catatan 21.7-9 "ekstraksi gagal = data lama utuh" hanya benar untuk ekstraksi, bukan untuk penukaran folder. | `store/bundle.py` `restore_bundle`, `_swap_files_dir` | Terbukti dari kode; kegagalan `os.replace` perlu probe Windows |
| R-06 | Rendah | 21.7-9 (G-08) | Edit/ulang pesan sesaat setelah Stop bisa ditolak 409. `DELETE …/messages` menolak bila `ai_status == "generating"`, tetapi status `idle` dipasang lewat executor setelah pembatalan (`_schedule_stream_idle`), dan status `generating` sisa proses mati baru dibersihkan `reset_stale_ai_status` setelah 15 menit. UI (`chat-store.ts` edit/retry) menampilkan "edit delete failed". Pemeriksaan yang lebih tepat: apakah ada run hidup untuk percakapan itu di `layer.runs`. | `routers/conversations.py` `delete_messages_from`; `chat_pipeline/stream_response.py` `_schedule_stream_idle` | Perlu probe UI (urutan Stop lalu Edit) |
| R-07 | Rendah | 21.8 | Keluarga shell kini terbuka dari WhatsApp tanpa kartu: `process_manage` (bertingkat `read`, termasuk `stop`) dan `read_shell_output` tidak lagi ditolak `_shell_family_denied`. `process_manage` dibatasi ke proses percakapan itu (`visible_to`), jadi wajar; `read_shell_output` tidak dibatasi per percakapan (hanya butuh id output yang valid). Sama dengan Telegram ber-`WORKS_TELEGRAM_EXEC`, tetapi tidak disebut di keputusan 21.8. | `tools_local.py` `_shell_family_denied`, `_read_shell_output`, `_process_manage` | Terbukti dari kode; dampak kecil karena id harus diketahui. Keputusan pemilik 2026-11-01: dibatasi per percakapan |

### Diterima, tidak diperbaiki (dicatat supaya tidak diaudit ulang)

- 21.7-3b: kuota harian diperiksa sebelum panggilan dan dihitung sesudah berhasil, jadi giliran paralel bisa melewati batas paling banyak sejumlah giliran yang berjalan bersamaan. Disebut terang di docstring `_check_quota`; harga yang wajar untuk tidak menghabiskan kuota pada percobaan gagal.
- 21.7-2: `_write_blob` memeriksa `exists()` lalu `os.replace`, sehingga jaminan "tidak menimpa" tidak atomik lagi. Jalur blob memakai uuid baru, jadi tabrakan praktis mustahil.
- 21.7-4b: pemeriksaan `page_changed` di `vault_fill` masih punya jendela kecil antara pemeriksaan dan pengetikan. Mengecilkan risiko B-F13, tidak menghilangkannya; menutup penuh butuh dukungan di server browser.
- 21.7-10: `_local_files` menyimpan sampai 12 berkas x 8 MB (±96 MB) di memori proses, termasuk dari percakapan incognito. Hanya di memori dan hilang saat restart; batasnya bisa diturunkan bila perlu.
- 21.7-7: `task_id` diwarisi lintas kartu, jadi penghitung per tugas (memory_save, TTS, skill, subagen) berlanjut sepanjang rangkaian kartu dan audit sesudah kartu tercatat dengan id tugas asal. Itu memang tujuan AB-07-14.

### Yang diperiksa dan tidak bermasalah

21.7-1 (auto-approve status, retensi, usage stream, env_refs, G-18), 21.7-2/2b (audit `record_quietly`, URI `mode=ro`, kunci kuota, kunci checkpoint, kunci pemulihan, `outside_access` tertutup saat rusak, lease kedaluwarsa pada hapus kartu), 21.7-3/3b (contextvars executor, kunci `key_pool`, klien httpx bersama yang tidak pernah ditutup adapter), 21.7-5/5b (pola bahasa), 21.7-6 (komentar migrasi 0027 aman: runner migrasi tidak memakai checksum), 21.7-7 (cek percakapan `open_file` berlaku karena jalur desktop juga mengisi `run_context.conversation_id`; API belajar mengembalikan `mode`), 21.7-8, dan sisa 21.7-9/10 (heartbeat lease, `expire_due`, anchor side chat, start/stop terjaga). Alur kartu angka WhatsApp 21.8 (masa berlaku, satu kartu per nomor, `pending_id` server) sesuai keputusan.

## Fase perbaikan 21.9 (rencana disetujui untuk dikerjakan; keputusan R-07: dibatasi, pemilik 2026-11-01)

### Aturan kerja

- Dua cabang dari `origin/main`, satu PR per cabang, berurutan (keduanya menyentuh `docs/design/rencana-perbaikan-fase-21.md`):
  - **21.9-1 `fase-21-9-1-kanal-shell`**: R-01, R-07 (kebijakan izin dan shell).
  - **21.9-2 `fase-21-9-2-giliran-data`**: R-02, R-03, R-04, R-05, R-06 (lampiran, TTS, ringkasan, pemulihan, hapus pesan).
- Tiap butir: tes regresi dulu (gagal pada `main`), lalu perbaikan, lalu dokumen di commit yang sama. Suite penuh `run_offline_tests.py` 0 gagal, `test_docs_sync` hijau, PR, CI hijau, merge commit.
- Implementasi oleh Sonnet; Opus hanya meninjau bila ada keraguan desain. Tidak ada migrasi skema di fase ini.
- Selesai 21.9 = semua tabel di bawah bertanda SELESAI di dokumen ini dan baris 21.9 di `rencana-perbaikan-fase-21.md` diperbarui. Sesudahnya: rilis tunggal (dengan evaluasi kualitas respons di verifikasi rilis).

### 21.9-1 Kanal dan shell

**R-01: shell dari WhatsApp selalu kartu**

- `services/agent/tools_local.py`, `request_approval`: sesudah `verdict = approval_policy.evaluate(...)`, tambahkan aturan kanal:
  `if context.channel == "whatsapp" and TIERS[tool] == TIER_EXEC and verdict.kind in ("allow", "session"): verdict = Verdict("ask")`.
  Letakkan bersama pengetatan lain (hook, secrets, subagent) dengan komentar `21.9-1, R-01`.
- Cabang persetujuan pintar (`smart_approval.allows`) dilewati untuk kombinasi yang sama.
- Kedua tempat memakai satu fungsi kecil `_card_only(context, tool)` (kanal `whatsapp` dan tingkat `exec`). Jangan sentuh `approval_policy.evaluate` (dipakai juga oleh desktop).
- Auto sudah tertutup (`AUTO_CHANNELS` tanpa WhatsApp); cukup tes penjaga.
- Tes baru `test_kanal_shell_21_9_1.py`:
  - aturan izinkan `run_shell` yang cocok + kanal `whatsapp` -> kartu (tidak dieksekusi); kanal `desktop` dengan aturan yang sama -> jalan tanpa kartu (perilaku lama).
  - persetujuan pintar menyala + `whatsapp` + perintah berisiko rendah -> kartu; `smart_approval.allows` tidak dipanggil.
  - izin sesi yang tercatat untuk percakapan WhatsApp (dibuat langsung lewat `remember_session`) -> tetap kartu.
  - blocklist keras dan aturan tolak tetap menang di WhatsApp.
  - `write_file` (tingkat `write`) dari WhatsApp tetap mengikuti aturan izinkan seperti sekarang (cakupan R-01 hanya `exec`).
- Dokumen: teks yang ditulis 21.8 (kapabilitas, kartu Settings, `remote.md`, ARCHITECTURE) kini benar; tambahkan kalimat di `services/agent/docs/tools-and-permissions.md` bagian urutan keputusan: "WhatsApp: tool `exec` mengabaikan aturan izinkan, izin sesi, dan persetujuan pintar."

**R-07: `read_shell_output` hanya untuk percakapan asalnya (semua kanal)**

- `services/agent/shell_output.py`:
  - `save(text, conversation_id=None)` menulis berkas pendamping `<id>.owner` berisi id percakapan (string kosong bila tanpa percakapan); pemanggil `save` di `tools_local.py` (cari `shell_output.save` / `condense`) meneruskan `run_context.current().conversation_id`.
  - `read(output_id, offset, limit, *, conversation_id, channel)` mengembalikan `None` bila pemilik tidak cocok. Berkas lama tanpa `.owner` hanya terbaca dari kanal `desktop` (kompatibel untuk output yang dibuat sebelum 21.9, tertutup untuk kanal jauh).
  - `_prune` menghapus `.owner` bersama `.txt`.
- `tools_local._read_shell_output` memakai pemilik dari `run_context`; galat tetap `output_not_found` (tidak membocorkan bahwa id itu ada di percakapan lain).
- `process_manage` sudah dibatasi `visible_to`; tidak diubah.
- Tes (berkas yang sama):
  - output dari percakapan A tidak terbaca dari percakapan B (desktop maupun WhatsApp);
  - output A terbaca dari A;
  - berkas lama tanpa `.owner`: terbaca dari desktop, `output_not_found` dari WhatsApp/Telegram;
  - prune membuang kedua berkas.
- Dokumen: `tools-and-permissions.md` baris `read_shell_output` ("hanya output dari percakapan yang sama").

### 21.9-2 Lampiran, TTS, ringkasan, pemulihan, hapus pesan

**R-02: rujukan `local://` tidak pernah dikirim ke Gemini**

- `services/agent/providers/gemini.py`, `_to_sdk_part`, cabang `kind == "file"`: bila `part["uri"]` diawali `local://`, pakai `local_replacement(part, allow_pdf=True)`:
  - hasil `inline` -> `types.Part.from_bytes(...)`;
  - hasil `text` -> `types.Part.from_text(...)`;
  - `None` -> `types.Part.from_text(text=unavailable_file_text(part))`.
  URI lain (Gemini Files) tetap `from_uri`.
- Periksa juga jalur yang memakai `ref.uri` di luar adapter (`wait_until_readable` memanggil `client.files.get(name=None)`): lewati rujukan lokal secara eksplisit (`name` kosong), jangan bergantung pada `state=None`.
- Tes `test_giliran_data_21_9_2.py`:
  - part `file` `local://` gambar yang diingat -> `Part` ber-`inline_data`, bukan `file_data`;
  - `local://` tak dikenal -> part teks catatan;
  - URI `https://generativelanguage…` -> tetap `file_data`;
  - `wait_until_readable` dengan rujukan lokal tidak memanggil `get_fn`.

**R-03: "Read aloud" untuk jawaban panjang**

- `schemas.TtsRequest.text`: `max_length` dinaikkan menjadi batas badan yang wajar (mis. 200.000, sama dengan ekspor dokumen) supaya bukan lagi batas fitur.
- `routers/tts.py`: konstanta `TTS_MAX_CHARS` (5.000; pakai yang sama dengan `tools_local.TTS_MAX_CHARS` bila nilainya sama, atau impor dari satu tempat). Teks lebih panjang dipotong pada akhir kalimat terakhir sebelum batas (fallback: spasi terakhir, lalu potong keras), lalu kirim header `X-TTS-Truncated: 1`.
- UI (`apps/ui/src/lib/chat-sse.ts` `fetchTtsAudio`, `chat-actions.tsx`): bila header ada, tampilkan toast info satu kali "Reading the first part of this answer." (sentence case, Apple HIG). Tidak ada pemutaran berangkai di fase ini.
- Tes:
  - teks 8.000 karakter -> 200, `generate_speech` menerima <= 5.000 karakter yang berakhir di batas kalimat, header ada;
  - teks pendek -> tanpa header;
  - teks kosong/spasi -> 400 seperti sekarang;
  - tes vitest untuk toast.

**R-04: `/compact` saat ringkasan latar berjalan**

- `conversation_summary.py`: tambah `class SummaryBusy(Exception)`; `refresh_summary` melempar `SummaryBusy` (bukan `None`) bila pembuat lain sedang berjalan.
- `schedule_summary_refresh.work`: tangkap `SummaryBusy` lebih dulu dan diam (tanpa warning); galat lain seperti sekarang.
- `compaction.py`: tangkap `SummaryBusy` -> `{"compacted": False, "reason": "busy"}`. Pemetaan pesan `/compact` untuk `busy`: "A summary is being made right now. Try again in a moment." (cari tempat `nothing_to_compact` diterjemahkan, di backend atau UI, dan tambahkan `busy` di sana).
- Tes:
  - pembuat kedua saat pertama masih memegang kunci -> `SummaryBusy`;
  - `compaction.run` -> `reason == "busy"`;
  - jalur latar tidak mencatat warning.

**R-05: pemulihan ZIP selalu menghasilkan pasangan database dan berkas yang serasi**

- `store/bundle.py`, `restore_bundle`: urutan baru sesudah ekstraksi ke `stage` dan `create_bundle(safety_copy)`:
  1. tukar `files/` -> `old`, `stage` -> `files/` (bila gagal: kembalikan `old`, angkat `RestoreError`; database belum disentuh);
  2. `restore_database(staged, …)`; bila gagal: kembalikan `files/` dari `old` (tukar balik), angkat ulang;
  3. sukses: hapus `old`.
- Pecah `_swap_files_dir` menjadi `_swap_in(stage, root) -> old` dan `_swap_back(old, root)` supaya langkah 2 bisa membatalkan langkah 1.
- Pesan galat penukaran: "Some files are in use. Close previews and try the restore again."
- Tes:
  - `os.replace` dipaksa gagal pada penukaran -> database tidak berubah, `files/` lama utuh;
  - `restore_database` dipaksa gagal -> `files/` kembali ke isi lama;
  - jalur sukses tidak berubah (tes 21.7-9 tetap hijau).

**R-06: hapus pesan diputuskan dari run yang hidup, bukan `ai_status`**

- `run_manager.py`: `def active_for(self, conversation_id) -> bool` (ada run untuk percakapan itu yang belum `finished` dan belum `stop_requested`).
- `routers/conversations.py` `delete_messages_from`: 409 `conversation_busy` hanya bila `layer.runs.active_for(conversation_id)`. Run yang sudah diminta berhenti tidak menghalangi. `ai_status` tidak lagi dipakai di sini.
- Probe dulu di UI dev (`.preview-data`): Stop lalu Edit segera. Catat hasil di dokumen ini sebelum dan sesudah.
- Tes:
  - run hidup -> 409;
  - run `stop_requested` -> hapus berhasil;
  - `ai_status='generating'` tanpa run hidup (sisa proses mati) -> hapus berhasil;
  - tes 21.7-9 lama disesuaikan.

### Status

| Butir | Sub-fase | Status |
|---|---|---|
| R-01 | 21.9-1 | SELESAI (cabang `fase-21-9-1-kanal-shell`) |
| R-07 | 21.9-1 | SELESAI (cabang `fase-21-9-1-kanal-shell`) |
| R-02 | 21.9-2 | SELESAI (cabang `fase-21-9-2-giliran-data`) |
| R-03 | 21.9-2 | SELESAI (cabang `fase-21-9-2-giliran-data`) |
| R-04 | 21.9-2 | SELESAI (cabang `fase-21-9-2-giliran-data`) |
| R-05 | 21.9-2 | SELESAI (cabang `fase-21-9-2-giliran-data`) |
| R-06 | 21.9-2 | SELESAI (cabang `fase-21-9-2-giliran-data`) |
