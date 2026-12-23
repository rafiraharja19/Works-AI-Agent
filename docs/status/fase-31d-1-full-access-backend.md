# 31d.1 Backend mode Full access: status (2026-12-23)

Desain A–J di bawah sudah diimplementasikan dan diuji; ADR, `security-model.md` §20, dan mockup berstatus disetujui. Penyimpangan dicatat di bagian akhir ADR. Tinggal: PR ke `main` sampai `ci-ok` hijau (JANGAN merge). UI (31d.2) belum: `chat-mode-picker.tsx` belum mengenal `full_access`.

## Keputusan

Sumber: `docs/design/adr-31d-full-access.md` ("Rancangan", "Tabel per permukaan", "Batas yang tetap berlaku", "Prompt injection tanpa kartu", "Pewarisan", "Uji per irisan", "Keputusan untuk pemilik"), `docs/design/rencana-fase-31b-31d.md` baris 31d.1, `docs/security-model.md` §20.

Keputusan pemilik: semua rekomendasi ADR disetujui, kecuali keputusan 2 yang lebih ketat. Di giliran yang sudah membaca isi untrusted (web, berkas dari luar, hasil tool luar), kirim pesan atau data ke luar dan perintah shell DITOLAK di giliran itu. Pekerjaan lain tetap jalan tanpa kartu. Penolakan menjelaskan alasannya kepada model dan pemilik. Juga berlaku: (1) pekerjaan yang dipicu orang lain tidak pernah Full access; (3) perintah dengan rahasia ditolak di giliran tercemar; (4) chat baru tidak otomatis Full access; (5) di luar folder ditolak tanpa kartu; (6) shell tidak terkurung folder, dinyatakan terus terang; (7) hook yang meminta konfirmasi membuat aksi ditolak; (8) menghubungkan MCP baru tetap memakai kartu; (9) audit gagal ditulis berarti aksi dibatalkan.

Keputusan koordinator (sudah dibalas, jangan balas lagi):
- "Berkas dari luar" = lampiran, unduhan, dan hasil tool luar. Berkas lokal biasa dan output shell sendiri tidak menandai giliran.
- Ditolak setelah tercemar: kirim pesan, shell, tulisan Google, `vault_fill`, `execute_code`, `coding_agent`, `mcp_call` bukan-baca. Bendera baca-saja tidak ada atau tidak dikenal = bukan-baca.
- Aksi browser TIDAK masuk larangan ini; tetap ikut batas browser yang ada.
- Tanda tercemar bertahan sampai giliran selesai (resume, pindah model, subagen dari giliran itu) dan tidak bisa dihapus model. Hanya berlaku di Full access; Manual, Plan, Auto tidak berubah. Penolakan menyebut sebabnya dan bahwa pemilik bisa mengirim pesan baru.
- Celah yang diketahui, ditulis di ADR, security-model, dan PR bagian **"Yang perlu diputuskan pemilik"**: curl lewat shell tidak menandai giliran; URL `web_search`/`web_extract` bisa membawa data keluar; aksi browser bisa mengirim formulir.

## Desain

A. **Taint dua tingkat.** `run_context.mark_tainted` mengisi bila kosong atau menimpa nilai lemah `ext:` dengan nilai kuat. Baru: `mark_external(source)` = `mark_tainted("ext:"+source)`; `tainted_by()` hanya mengembalikan nilai kuat (perilaku lama tetap); `turn_taint()` mengembalikan mentah untuk gerbang Full access. Simpan nilai MENTAH di `pending_tool_calls.py` (~199) dan state auto-continue `stream_response.py` (~233-303). `resume_response.py` ~550 (learning) hanya nilai kuat. `scheduler.py` ~155: `ext:` tidak boleh menutupi `web_attachment_taint`. Panjang tetap ≤80.

B. **Tandai eksternal terpusat** di `untrusted.mark()`: `mcp:*` (bukan mcp-catalog), `skill:*`, `tool:*` (bukan `tool:list_tools`), `coding_agent*`. BUKAN `file:`, `folder:`, `search:`, `shell:`, `shell-output:`, `process:`, `memory`. Tandai juga: giliran dengan berkas terlampir, `view_image` atas `attachment`, dan berkas unduhan (`os.path.exists(str(path) + ":Zone.Identifier")`) di `_read_file`, hasil `_search_files`, `_view_image`.

C. **`work_mode.py`:** `MODES` + `full_access`; `FULL_ACCESS_CHANNELS = {desktop, scheduler, telegram, whatsapp, web-remote}` dipakai `allowed_for_channel`; `set_mode` full_access hanya `channel == "desktop"` dan tidak diingat; `last_mode()`/`set_last_mode` tidak pernah full_access (PUT `/api/work-mode/settings` pakai Literal terpisah; PUT mode percakapan menerima full_access, sertakan `principal_for(request).channel`).
- `live_mode(context)`: bila `bot_id`, pakai `bot_policy.resolve(team_id, bot_id, channel).work_mode` (error = manual; mode percakapan diabaikan); selain itu mode percakapan. Run jadwal (route = job yang ada): ambil yang lebih rendah menurut `WORK_MODE_ORDER` antara itu dan `job.mode`.
- `full_access_active()`: False bila tanpa `task_id`, side chat, kanal di luar daftar, `outcome[TURN_MODE_KEY] != full_access`, atau run `scheduler` bukan job yang `conversations.origin_channel` webhook/email. Selain itu `live_mode == full_access`; exception = False.
- `get()`: bila hasil resolusi full_access pada run aktif percakapan yang sama, kembalikan `live_mode(context)` supaya penurunan mode langsung berlaku (celah G2).
- `run_manager._drive` (~213-219), setelah `set_current`: `outcome[TURN_MODE_KEY] = run.work_mode` bila valid, selain itu `live_mode(...)`; error = manual.

D. `approval_policy.evaluate` (~436): setelah `restrictions`, bila `work_mode.full_access_active()` kembalikan `Verdict("full_access")`.

E. `tools_local.request_approval` (702-770): tangani verdict `full_access` tepat setelah `evaluate`, SEBELUM semua penurunan; hapus cabang `bot_full_access` (755-758). Tolak dengan error (tidak pernah kartu) bila: `outside_access`; `move_files` yang `touches_outside`; `tool_hooks.forced()` atau `tool_gate`; `turn_taint` terisi dan tool ∈ {send_message, run_shell, execute_code, coding_agent, vault_fill} atau `mcp_call` bukan browser. Lalu tulis audit DULU (`source="full_access"`, mode, kanal, tainted_by, `_audit_args`); `audit_event` (321-328) harus mengembalikan bool; gagal = tolak. Baru `_mark_auto(_execute_approved(tool, args), "full_access")`. `_do_mcp` memanggil browser dengan `approved=True`, jadi situs baru ikut diizinkan: cocokkan dengan baris browser di tabel ADR.

F. **`bot_policy.py`:** `is_full_access` (148-150) dan `_narrow_work_mode` (~601) pakai `FULL_ACCESS_CHANNELS`; `validate_work_mode_change` (273-284) 403 bila full_access dan kanal bukan desktop. `test_bot_policy.py` 295-309 perlu diubah untuk telegram/whatsapp/web-remote (email tetap turun).

G. **`subagents.run_subagent`** (624-634) sekarang TIDAK meneruskan `team_id`, `bot_id`, `bot_policy`, `route` (celah: batas Bot tidak berlaku pada tool subagen). Teruskan; `outcome` anak = `TURN_MODE_KEY` dan taint mentah induk; taint anak naik ke induk sebagai `ext:`.

H. `store/jobs.py` `JOB_MODES` (baris 13, pesan error di 68-71) dan `routers/schedule.py` (36, 52) menerima `full_access`. Agen tidak bisa membuat/mengubah jadwal; templat, impor, dan usulan Bot sudah menurunkan atau menolak.

I. Tambahkan `approval_policy.py`, `work_mode.py`, `bot_policy.py`, `tools_local.py` ke `permissions.PROTECTED_RELATIVE`.

J. `tools_connect` tetap memakai kartu; `tools_plan` tidak berubah.

## Catatan temuan

- Tidak perlu migrasi: `conversations.work_mode` dan mode job tanpa CHECK.
- Jangan ubah `REMOTE_CHANNELS` dan `webhooks.py` (worker lain).
- UI `apps/ui/src/components/chat-mode-picker.tsx` memakai daftar mode tetap; percakapan `full_access` bisa tampil rusak sampai 31d.2. Sebut di PR.
- `auto_source` hanya dipakai `finalize.py` ~209-217, `resume_response.py`, `stream_response.py`, `tool_retry.py:86`; semuanya hanya cek ada/tidak, jadi nilai `full_access` aman di backend.
- `remote_access.py` hanya mengizinkan GET jadwal dan tidak membuka rute mode, jadi web-remote tidak bisa menulisnya.

## Sisa pekerjaan

PR #1079 sudah terbuka (`ci-ok` hijau di `643b1147`), JANGAN merge. Audit terpisah (`docs/status/audit-31d-1.md`) menemukan 6 hal; **belum ada satu pun yang diperbaiki**. Pekerja dispatch `ctx_2437c15c0e00` berhenti karena sudah 2 kali compact.

Tugas koordinator: perbaiki semua temuan, tiap temuan dengan tes yang gagal sebelum dan lulus sesudah; isi kolom status di berkas audit; perbarui ADR, `security-model.md`, dan isi PR (termasuk "Yang tidak sempat diperiksa"). Bila sebuah perbaikan mengubah perilaku Manual, Plan, atau Auto, berhenti dan tanya, kecuali temuan 4.

Saran potongan, dikerjakan berurutan karena satu cabang dan `tools_local.py` dipakai bersama:

| Potongan | Temuan | Titik mulai |
|---|---|---|
| A | 1 | `scheduler.py:99-180`, `work_mode.live_mode` |
| B | 2, 5, 6 | `chat_file_memory.py:170-192`; `tool_runtime.py:221-305`, `skill_sandbox.py:147`; `tools_local._full_access_refusal` |
| C | 3, 4 | `remote_access.py:45,64-85,238`; salin percakapan (`conversations.py:229-263`, `routers/conversation_tree.py:38-39`) |

Catatan untuk tiap temuan:

1. `resume_loop` dan `retry_turn` memakai `route` = id tugas lanjutan, sehingga batas mode job tidak ditemukan. **Awas (belum diperiksa):** percakapan run jadwal mungkin tidak menyimpan mode job; mengambil yang lebih rendah dari mode tersimpan secara buta bisa menurunkan semua jadwal Full access ke Manual. Periksa dulu. Subagen mewarisi `route`, jadi diduga ikut tertutup.
2. Selain `open_file`, periksa jalur lain yang membaca isi lampiran atau unduhan: pencarian isi berkas, ringkasan, pratinjau, memori berkas.
3. Perangkat `can_approve = 0` tidak pernah Full access; chat-nya tidak diubah; perangkat penyetuju tidak berubah. Belum diperiksa bagaimana identitas perangkat sampai ke `RunContext`.
4. Bawa `origin_channel`, `team_id`, `bot_id`. Periksa juga branch, ekspor/impor, dan side chat.
5. Hanya di Full access yang tercemar: tolak, kecuali data yang ada membuktikan hanya-baca dan tanpa jaringan.
6. Tolak `run_now`, `resume`, `delete` di giliran tercemar.

Tes: kelas yang sudah ada di `services/agent/test_full_access.py`; jalankan dengan `run_offline_tests.py -k full_access`. `test_channel_signin` (tautan kedaluwarsa) gagal lokal juga di `origin/main`.
