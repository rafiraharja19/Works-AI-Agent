> Salinan arsip rencana yang disetujui pemilik 2026-10-31 (disalin dari folder rencana Claude). Status terkini: docs/checkpoint-fase-21-audit-backend.md.

# Rencana: audit backend menyeluruh bertahap (kekakuan intensi + background learning + semua lapisan)

## Context
Pemilik (2026-10-31, setelah rilis 1.9.7) meminta audit backend `services/agent` sebelum pekerjaan berikutnya. Fokus utama:
1. **Kekakuan perintah**: model sering baru memakai kemampuan bila pengguna menyebut nama tool/kata kunci. Harus lebih natural dan memahami intensi.
2. **Background learning lebih agresif.**
3. Audit setiap bagian dan lapisan: celah, bug, ketidakjelasan, bias, ketidakefektifan, yang perlu ditambah atau dikurangi.
Audit dibagi beberapa fase supaya temuan tidak menyesatkan: setiap temuan diverifikasi ulang sebelum masuk laporan. Hasil akhirnya **laporan saja**, tanpa perbaikan kode. Perbaikan menjadi fase terpisah setelah pemilik meninjau (memori: Opus merencanakan/mengaudit, implementasi oleh Sonnet).

Cakupan: ~61,5 ribu baris kode aplikasi, 15 lapisan, 261 berkas tes, migrasi sampai 0060. Audit sebelumnya yang tidak diulang: `audit-orca-lanjutan.md` (T1–T5), `tinjauan-keamanan-15-12.md`, `audit-ekosistem(-2).md`, `uji-kapabilitas.md` (T16-x). Belum pernah diaudit utuh: pipeline chat + prompt/planner (baru dievaluasi kualitas), kanal, scheduler/workflow, store/recovery, lapisan provider.

## Temuan awal dari eksplorasi (bahan Fase 1–2; BELUM terverifikasi)
**Kekakuan intensi** (tidak ada klasifikasi intensi berbasis model, semuanya regex/kata kunci):
* `web_extract`, `text_to_speech` (dan kemungkinan `view_image`) ikut bundel `LOCAL_TOOL` yang hanya muncul bila ada folder diizinkan (`tools_local.py:279-294`): "baca link ini" gagal tanpa folder.
* Tool render hanya ditawarkan untuk jenis yang cocok regex (`stream_response.py:453-457`, `prompt_modules.py:33-50`): "bandingkan berdampingan" tanpa kata "tabel" → tidak ada `render_table`.
* Aturan prompt "hanya bila pengguna eksplisit" (diagram Mermaid hanya untuk kata "diagram/mermaid", `prompt_builder.py:566,719-728`; grafik teks `:601`; tabel bisa dicari `:702`; data pribadi `:1548`).
* Generasi gambar hanya lewat `IMAGE_GEN_KEYWORDS` (`router.py:62,159`); "gambarkan kucing" tidak memicu.
* `define_calculation` dipaksa tiap pesan berisi angka (`calc_tool.py:865-869`).
* Kandidat bug: `TTS_KEYWORDS` membuat `task_kind="TTS"` lalu `stream_response.py:194` melewati override `/model` dan routing peran.
* Pencarian tool MCP malas hanya hitung kata (`mcp_manager.py:418-430`), tanpa embedding/sinonim.
* Deskripsi skill dipotong 240 karakter, maks 40 skill di prompt (`skills_store.py:33,596`).
* Deskripsi tool sempit: TTS, `about_me_update`, `propose_skill`, `propose_subagent_profile`, `ask_user_question` (terlalu menekan pertanyaan klarifikasi), `capabilities`.
* Mode Plan/Auto/goal/model hanya lewat slash UI; backend tidak menyimpulkan.
* Bias bahasa: router/planner ~100 regex campuran ID/EN; prompt kaya ~37,7 ribu karakter, 68% katalog artefak.

**Background learning** (5 jalur aktif, semuanya hati-hati):
* Review setelah giliran (`learning.py:107-123`) hanya terpicu bila ada tool/koreksi; obrolan biasa tidak pernah dipelajari.
* Jalur resume (setelah kartu persetujuan/ask_user) tidak menjalankan review, ekstraksi, atau ringkasan (`resume_response.py:321-350`).
* Ekstraksi per giliran dan flush pra-ringkasan MATI default (`memory_extract.py:46`); bila hidup, di-await sebaris (memperlambat stream).
* Prompt sistem tidak berisi panduan kapan menyimpan memori/membuat skill; `memory_save` pasif.
* Habit review melewatkan pesan lama bila >40 antre, dan `last_at` maju walau model gagal (`learning_habits.py:67,113-118`).
* Dedup hanya hash persis (`learning.py:262`); recall hanya pakai pesan sekarang, importance tidak dipakai di ranking (`agent_memory.py:272-349`).
* Kegagalan hanya `logger.warning`; kuota terpakai sebelum panggilan model; komentar usang (`stream_response.py:806`, migrasi 0027).
* Celah keamanan sebelum dibuat agresif: tidak ada injection scan di `memory_save` dan ekstraksi (C).
* Model tersebar: C/E hardcode `gemini-3.1-flash-lite`, A/B pakai peran `light`.

## Fase audit
Cabang `fase-21-audit-backend`. Semua fase hanya membaca kode, menjalankan tes offline, dan skrip probe di folder data sementara (`WORKS_DATA_DIR` temp; DB nyata tidak disentuh). ID temuan `AB-<lapisan>-<nn>`.

**Fase 0: baseline dan rubrik.**
* Jalankan `run_offline_tests.py` (catat jumlah lulus/gagal sebagai baseline), catat commit `main`.
* Tetapkan rubrik:
  * Kategori: Kaku-intensi, Belajar, Bug, Celah, Ketidakjelasan, Bias, Inefisiensi, Tambah, Kurangi.
  * Keparahan: Tinggi (salah perilaku/keamanan/kehilangan data), Sedang, Rendah.
  * Status: TERKONFIRMASI (dibuktikan tes/probe atau jejak kode lengkap sumber→efek), MUNGKIN (jejak kode, belum dibuktikan), DITOLAK.

**Fase 1: kekakuan intensi (lapisan 2–5).** Telusuri jalur `router.classify_message` → `response_planner` → `prompt_builder`/`prompt_modules` → pemilihan tool (`stream_response.py:438-461`, `capabilities.py`) → deskripsi tool → dispatcher.
* Untuk tiap kemampuan (baca URL, TTS, gambar, render tabel/diagram/kuis, hitung, memori, skill, subagen, jadwal/pengingat, kirim, browser, kode, MCP malas, mode Plan/goal), buat matriks: frasa natural (ID dan EN, 3–5 variasi) → apakah tool ditawarkan, apakah prompt mengizinkan, apa yang memblokir.
* Bukti lewat probe deterministik: panggil `router.classify_message`, `response_planner.build_response_plan`, `tool_artifact_kinds`, `capabilities.gather`, dan daftar tool yang ditawarkan dengan pesan-pesan itu, tanpa memanggil model.
* Inventaris lengkap frasa "hanya bila/only when/explicitly" di prompt dan deskripsi tool, dinilai: wajar (aksi destruktif) atau terlalu kaku.

**Fase 2: background learning (lapisan 7 + bagian 2, 8).**
* Petakan jalur A–H (pemicu, default, model, tabel, batas).
* Probe: urutan giliran sintetis (obrolan biasa, preferensi tersirat, koreksi, resume setelah persetujuan) melalui `learning.detect_trigger`, `account_memory`, `memory_extract`, `learning_habits` dengan model palsu. Catat apa yang dipelajari dan apa yang terlewat.
* Nilai umpan balik ke prompt: recall, ranking, anggaran, stale.
* Hasil: usulan "mode belajar agresif" berupa daftar perubahan konkret, masing-masing dengan invarian keamanan yang wajib tetap: incognito/side chat, browser pribadi, redaksi rahasia, injection scan, gerbang supervisor + persetujuan pemilik untuk skill, audit, kuota, dan pemulihan kurator.

**Fase 3: sapuan per lapisan (15 lapisan).** Untuk tiap lapisan dari peta lapisan (HTTP, chat pipeline, prompt/planner/quality gate, provider, tools lokal, MCP, browser/vault, eksekusi kode/agen luar, subagen, izin/audit/mode, memori, skill/plugin/katalog/supervisor, kanal, scheduler/workflow, store/migrasi, keamanan, kompresi, berkas): baca berkas utama dengan daftar periksa yang sama:
* kebenaran/tepi;
* penanganan galat yang menelan;
* konkurensi/thread;
* validasi masukan dan batas kepercayaan;
* kode mati / flag usang;
* hardcode model/bahasa;
* drift dokumen;
* celah tes.
Pengerjaan berkelompok, 3 lapisan per batch, memakai agen Explore paralel. Hasil mentah masuk `audit-backend-data.md` sebagai MUNGKIN.

**Fase 4: verifikasi silang (anti-menyesatkan).**
* Setiap temuan Fase 1–3 dicek ulang oleh pemeriksa yang bukan penemunya: baca ulang file:line di `main` terkini, telusuri sumber→efek, dan bila bisa tulis probe atau tes kecil di scratchpad yang membuktikan.
* Hasilnya TERKONFIRMASI / MUNGKIN / DITOLAK. Yang DITOLAK tetap dicatat singkat dengan alasan (supaya tidak dilaporkan ulang).
* Temuan Tinggi wajib TERKONFIRMASI atau diturunkan.

**Fase 5: sintesis.**
* Laporan `docs/design/audit-backend.md` berisi:
  * ringkasan eksekutif (10 baris);
  * metodologi dan batasan;
  * temuan per fokus (intensi, belajar) lalu per lapisan, tiap temuan dengan bukti, dampak, rekomendasi, dan status;
  * daftar "tambah" dan "kurangi";
  * urutan perbaikan yang diusulkan sebagai sub-fase implementasi (tiap sub-fase dengan berkas, tes, dan risiko), dengan intensi natural dan belajar agresif di depan.
* Data lengkap di `docs/design/audit-backend-data.md`.
* Probe yang berguna disimpan sebagai `scripts/manual/audit_backend_probe.py` (hanya baca, deterministik, tanpa DB nyata).
* Entri PLAN (fase 21 audit, status menunggu tinjauan pemilik).

**Penutup.** `test_docs_sync` + suite offline hijau (dokumen dan skrip manual saja); commit, PR, CI hijau, merge sesuai aturan kerja. BERHENTI untuk tinjauan pemilik sebelum perbaikan apa pun.

## Berkas
Baru: `docs/design/audit-backend.md`, `docs/design/audit-backend-data.md`, `services/agent/scripts/manual/audit_backend_probe.py`. Diubah: `docs/PLAN.md` (entri fase 21), `services/agent/docs/code-map.md` bila skrip manual perlu dicatat. Tidak ada perubahan kode aplikasi.

## Verifikasi
* Probe dijalankan dua kali menghasilkan keluaran identik. Probe tidak membuka berkas `.db` nyata (memakai `WORKS_DATA_DIR` sementara, mengikuti pola penjaga `store/db.py::under_test_runner`).
* Setiap temuan Tinggi di laporan merujuk bukti probe/tes atau jejak kode lengkap; tidak ada temuan tanpa file:line.
* `run_offline_tests.py` 0 gagal (sama dengan baseline Fase 0); `test_docs_sync` hijau.
