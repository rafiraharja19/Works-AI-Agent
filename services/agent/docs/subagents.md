# Subagent paralel (Fase 5)

Model utama dapat memanggil tool `delegate` untuk membagi riset/pekerjaan ke beberapa subagent sekaligus. Induk menunggu semua hasil (sinkron), lalu merangkumnya.

## Aturan tetap (tidak bisa diubah lewat GUI)
- Izin subagent = `profile.tools` ∩ tool yang boleh dipilih ∩ izin induk; tidak pernah melebihi induk.
- Tidak ada subagent bersarang (kedalaman 1). `delegate`, `ask_user_question`, `render_*`, `define_calculation`, `open_file`, `personal_reminders` tidak dapat dipilih. Artifact/diagram hanya model utama.
- Tindakan berisiko (`write_file`, `run_shell`, tool MCP non-baca) tidak dijalankan subagent. Subagent berhenti dengan status `needs_approval` dan mengembalikan temuannya (`result`) plus `proposed_action` (`tool`, `args`, `summary`). **Agent utama yang melaksanakannya** dengan tool-nya sendiri, sehingga kartu persetujuan muncul di percakapan utama; subagent hanya memberi informasi, agent utama implementasi dan audit.
- Hasil subagent ditandai data tidak tepercaya (`untrusted.mark`); pemanggilan dicatat ke `audit_log` (`delegate`).
- Pembatalan tugas induk (stop/timeout) menghentikan subagent lewat `RunContext.cancel_event`.

## Format tugas dan laporan (31e.12, `agent_context/handoff.py`)
- Tiap item `delegate` wajib berisi `goal`, `constraints`, `materials` (lokasi: path, URL, id; tidak disalin), `done_when`, `evidence`. Item yang tidak lengkap ditolak dengan pesan yang menyebut field-nya, sehingga model bisa memperbaikinya.
- Aturan tetap subagent ada di `agent_context/rules/roles/subagent.md` + `rules/protocols/report.md` (disusun `agent_context/delivery.py`), ditambahkan sesudah instruksi profil.
- Laporan berjudul `RESULT`, `DONE`, `FOUND`, `REMAINING`, `EVIDENCE`. Laporan kosong atau tidak sesuai format TIDAK dibuang: teksnya diteruskan apa adanya dengan `report_problem` di hasil `delegate` (dan catatan di hasil tugas latar). Laporan benar yang terpotong `max_result_chars` diberi alasan `truncated`, bukan rusak. Teks untuk pemilik (chat hasil riset latar, notifikasinya, pratinjau aktivitas `delegate`) disusun `handoff.owner_view`: isi `RESULT` lebih dulu, lalu `Findings`, `Not finished`, `Sources` bila bukan `none`; `DONE` disembunyikan. Agen induk menerima teks utuh.

## Dapat diubah pengguna (SQLite, API `/api/subagents/*`, UI di Fase 8)
- Pengaturan: `enabled`, `max_parallel` (default 3), `max_per_task` (6), `max_items_per_call` (5), `default_profile`, dan pagar biaya `max_tokens_per_subagent` serta `max_tokens_per_task` (**default 0 = tanpa batas**, untuk pengujian). Token dihitung dari telemetri provider setelah tiap langkah model; bila terlampaui subagent berhenti (`budget_exceeded`, `budget: tokens`) dan pemakaian tercatat di `subagent_runs.tokens`.
- Profil: nama, deskripsi, instruksi, model (kosong = peran `subagent`, lalu `light`, lalu `gemini-3.1-flash-lite`), checklist tool, `max_seconds` (10-900), `max_steps` (1-20), `max_result_chars` (200-8000), `skills` (nama skill terpasang; instruksi subagent hanya memuat nama dan deskripsinya, isinya dibuka saat perlu lewat `use_skill` yang dipinjamkan terbatas pada skill profil itu. Isi tetap dimuat penuh bila `use_skill` akan menolaknya (skill tools mati, `disable_model_invocation`, syarat tak terpenuhi) atau kebijakan bot melarang `use_skill`. Pengaturan `skill_char_budget` (0 = tanpa batas, diisi di Settings > Subagents) membatasi total isi skill, dimuat maupun dibuka, dengan penanda `[truncated: skill budget]`; hanya skill aktif dan utuh hash-nya, tanpa tambahan izin; `propose_skill` tidak dapat dipilih).
- Profil bawaan **Peneliti** dan **Peringkas** adalah baris biasa: dapat diubah, dihapus, diduplikasi, dan di-reset (`profiles-reset-defaults`; profil buatan pengguna tidak disentuh).

## Sakelar per profil dan penjaga (20.3)
* Tiap profil punya `enabled` (migrasi 0059, bawaan aktif). Profil mati tidak muncul di deskripsi tool `delegate` dan di `capabilities_overview`, dan tidak bisa dipanggil walau disebut namanya (`resolve_profile` -> `None` -> hasil `failed`). Profil `default_profile` tidak bisa dimatikan (409 `default_profile_in_use`) dan profil mati tidak bisa dijadikan default. Bila data lama membuat default mati, `resolve_profile` memakai profil menyala pertama; bila semua mati, `delegate` tidak ditawarkan.
* `subagents._profile_guard` menolak panggilan tool di luar `effective_tools` profil (`tool_not_in_profile`) sebelum sampai ke dispatcher.
* Impor profil dari UI (Settings > Subagents > Import profiles) memakai rute `POST`/`PATCH` profil yang sama; berkas boleh memuat `enabled`, dan profil baru tanpa `enabled` di berkas masuk dalam keadaan **mati**.

## Usulan profil dari model utama (20.3 tahap C)
* Tool `propose_subagent_profile` (hanya model utama di desktop; `LOCKED` untuk subagen; tidak ditawarkan di Telegram, WhatsApp, email, webhook, run jadwal, atau incognito/side chat; diblokir di mode Plan) memasukkan usulan ke antrean `subagent_profile_proposals`. **Usulan tidak membuat profil.** Argumen = field profil + `reason` wajib; `model` dan `enabled` tidak bisa diusulkan; tool dan batas divalidasi dengan aturan profil yang sama (tool harus dapat dipilih subagen).
* Batas: maks 3 usulan terbuka; id yang sudah dipakai profil, sudah menunggu, atau pernah ditolak ditolak (`Reset` di Settings > Subagents menghapus ingatan penolakan). `similar_to` menunjuk profil yang deskripsinya mirip.
* Pemilik memutuskan di Inbox atau Settings > Subagents: **Create** (profil mulai mati), **Edit then create**, atau **Dismiss**. Audit mencatat usulan dengan pelaku `agent` (keputusan `asked`) dan keputusan pemilik dengan pelaku `user` (`approved`/`denied`). Isi usulan adalah teks buatan model dan ditampilkan sebagai teks polos.

## Status hasil per subagent
`completed`, `failed`, `cancelled`, `budget_exceeded`, `needs_approval`. Kegagalan satu subagent tidak mengganggu yang lain. Riwayat di `subagent_runs`; run yang tertinggal `running` saat start ditandai interrupted.

## Peringatan di GUI
Respons profil memuat `warnings`, dan `GET /api/subagents/tool-warnings?tools=a,b` dipakai checklist secara langsung. Peringatan **tidak memblokir**: `read_and_outbound` (tool baca lokal `read_file`/`list_dir`/`memory_search` bersama `web_search`: halaman web berisi instruksi jahat dapat membocorkan data lewat kueri pencarian; sarankan memisahkan profil) dan `needs_approval` (tool yang hanya diusulkan).

## Tugas latar: `/bg` dan `delegate` background (15.5-f, `background.py`)
* **`/bg <tugas>`** di composer memulai satu sesi agent penuh di percakapan baru bernama "Background: ..." (kanal desktop, batas 900 dtk dan 10 langkah) dan langsung kembali; chat yang sedang dibuka tidak terganggu. Tool berisiko tetap lewat kartu persetujuan di percakapan itu dan muncul di Inbox sebagai pertanyaan; tanpa orang sesi berhenti di `needs_approval`.
* **`delegate` dengan `background=true`** menjalankan sub-tugas yang sama (profil, tool, dan batas seperti `delegate` biasa) di thread tanpa menunggu; tool langsung menjawab `started` dan menyuruh agent mengabari pengguna. Event pembatalan induk TIDAK dipakai (Run Manager menyetelnya begitu giliran induk selesai); tiap tugas latar punya event sendiri. Tidak ada induk yang bisa menyetujui, jadi tindakan berisiko yang diusulkan subagent tidak dijalankan dan hanya dilaporkan di hasilnya. Hasil ditulis sebagai satu pesan asisten di percakapan baru "Background: ...".
* **Batas dan hasil:** maks 3 tugas latar aktif sekaligus (409 di atasnya). Selesai/gagal/menunggu persetujuan memicu notifikasi riwayat + desktop dan item Inbox "Background task" (3 hari, atau sampai ditandai dibaca); yang sedang berjalan tampil di bagian "Running in the background". Backend yang dimulai ulang menandai tugas yang masih berjalan sebagai gagal (`backend_restarted`).
