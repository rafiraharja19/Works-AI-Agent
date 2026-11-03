# Skrip manual backend

Skrip di direktori ini memanggil layanan **NYATA** (Gemini/Groq, Anthropic lewat Claude Code, Docker, PyPI, edge-tts) dan **tidak** dikumpulkan oleh `run_offline_tests.py` maupun `npm run test:all`. Kunci dan token diberikan lewat variabel lingkungan, tidak pernah ditulis ke berkas.

Jalankan dari `services/agent/` dengan Python proyek (`.venv`); shim di awal tiap skrip menambahkan direktori modul aplikasi ke `sys.path`:

```text
.venv/Scripts/python.exe scripts/manual/gelombang/wave1.py      # penyusunan gelombang katalog (wave1/wave2_build, wave1_sync, collide); ubah jalur scratchpad di awal skrip; lihat docs/checkpoint-2026-10-30-gelombang-3.md
.venv/Scripts/python.exe -I scripts/manual/audit_backend_probe.py    # Fase 21: frasa natural -> keputusan router/planner/gerbang tool dan pemicu belajar, tanpa model; hanya baca, folder data sementara, keluaran deterministik
.venv/Scripts/python.exe -I scripts/manual/audit_backend_probe_learning.py   # Fase 21: belajar latar dengan model palsu (review, kuota, dedup, habit, recall); hanya baca, DB di memori, deterministik
.venv/Scripts/python.exe -I scripts/manual/audit_backend_probe_capabilities.py   # Fase 21: matriks kemampuan lain (bendera tool vs frasa) dan penyimpulan mode Plan/goal/Auto; hanya baca, DB di memori, deterministik
.venv/Scripts/python.exe -I scripts/manual/audit_backend_verify_subagent.py   # Fase 21: verifikasi AB-06-01 (subagen melewati kartu lewat izin sesi); hanya baca, DB di memori
.venv/Scripts/python.exe -I scripts/manual/audit_backend_verify_gate_email.py  # Fase 21: verifikasi AB-03-01 (gate hanya kata Indonesia) dan AB-09-01 (autentikasi email); hanya baca
.venv/Scripts/python.exe -I scripts/manual/audit_backend_verify_channel.py     # Fase 21: verifikasi AB-07-01 (payload webhook memicu simpan preferensi akun); hanya baca, DB di memori
.venv/Scripts/python.exe -I scripts/manual/audit_backend_verify_secrets_extraction.py  # Fase 21: verifikasi E-01 (status "tidak jelas" dianggap confirmed), E-06/E-07/E-09 (redaksi dan gerbang rahasia); hanya baca
.venv/Scripts/python.exe -I scripts/manual/seed_ui_audit.py --data-dir <folder sementara>   # Fase 14b.T: data uji sapuan UI (percakapan per kanal, 10 varian kartu, widget ekstrem, 300 pesan, catatan Explain, server MCP palsu `fake_mcp_server.py` dengan 100 tool); `--data-dir` wajib, folder data nyata (%APPDATA%\Works) ditolak, idempoten; dipakai `apps/desktop` `npm run test:ui-sweep`
.venv/Scripts/python.exe -I scripts/manual/uji_migrasi_salinan.py <salinan works.db>   # audit 14b.B3: migrasi pada SALINAN data nyata (mis. cadangan di backups/); hitungan baris, quick_check, foreign_key_check, kolom/tabel baru; menolak berkas hidup di %APPDATA%\Works
.venv/Scripts/python.exe -I scripts/manual/skenario_source_artifact.py [--db <salinan works.db>]   # N14b-13: skill/plugin terpasang -> artifact web-app harus membawa `source` skill/plugin (tanpa AI; memakai skills/ dan plugins/ di %APPDATA%\Works hanya-baca)
.venv/Scripts/python.exe -I scripts/manual/uji_alur_penuh.py --key-db <salinan works.db bertabel secrets>   # audit 14b.B3: alur penuh dengan AI SUNGGUHAN pada data sementara (hanya kunci gemini_api_key disalin; pakai kuota kecil): pemakaian per pesan, stop, /context, chapter, side chat, pengaturan UI; periksa [DB] dan [API]
.venv/Scripts/python.exe scripts/manual/verify_manifest.py berkas.json  # internet (npm/PyPI): gerbang pra-unduh atas berkas manifes katalog (1.9.0), tanpa DB
.venv/Scripts/python.exe scripts/manual/live_docker.py          # butuh daemon Docker: pengerasan DockerExecutor (B7)
.venv/Scripts/python.exe scripts/manual/live_providers.py       # GROQ_API_KEY / GEMINI_API_KEY: chat, stream, tool call, fallback
.venv/Scripts/python.exe scripts/manual/live_judge.py           # Docker (+ CLAUDE_CODE_OAUTH_TOKEN untuk uji penuh): penilai Claude
.venv/Scripts/python.exe scripts/manual/live_plugin_playwright.py  # Node + Edge: plugin Playwright (plugins/playwright) dengan server MCP nyata
.venv/Scripts/python.exe scripts/manual/live_browser_vault.py     # Node + Edge: browser Works (izin per situs, tautan keluar, CDP) dan brankas (vault_fill) pada halaman login lokal; tanpa LLM/rahasia
.venv/Scripts/python.exe scripts/manual/live_execute_code.py      # butuh daemon Docker: execute_code (jaringan mati, root read-only, tanpa mount berkas pengguna, RPC, batas memori/waktu); tanpa LLM/rahasia
.venv/Scripts/python.exe scripts/manual/live_gates.py           # Docker: gerbang deterministik supervisor
.venv/Scripts/python.exe scripts/manual/live_pipeline.py        # Docker + token: pipeline lengkap kandidat
.venv/Scripts/python.exe scripts/manual/live_skill_authoring.py # Docker + token: skill buatan agent
.venv/Scripts/python.exe scripts/manual/live_tool_authoring.py  # Docker + token: tool buatan agent
.venv/Scripts/python.exe scripts/manual/live_tool_runtime.py    # Docker: tool dijalankan di kontainer pakai-buang
.venv/Scripts/python.exe scripts/manual/live_tool_network.py    # Docker: jaringan per domain manifest
.venv/Scripts/python.exe scripts/manual/live_tool_mounts.py     # Docker: mount dan env tool
.venv/Scripts/python.exe scripts/manual/live_tool_deps.py       # Docker + PyPI: dependensi pihak ketiga ber-hash
.venv/Scripts/python.exe scripts/manual/live_fixer.py           # Docker + token: fixer dan putaran penilai-fixer
.venv/Scripts/python.exe scripts/manual/audit_manifest.py      # 20.1 ulang: audit dari manifes katalog + tool bawaan, tanpa DB/jaringan (docs/design/audit-ekosistem-2-data.md)
.venv/Scripts/python.exe scripts/manual/load_test_chat.py       # B8: beban ringan terhadap backend yang sedang jalan
```

Skrip lama (`manual_*`, `depth_*`, `phase310_*`) berasal dari versi hosting dan hanya dipertahankan sebagai eksperimen; kompatibilitasnya dengan API sekarang tidak dijamin. Hasil uji nyata yang lulus dicatat di `docs/PLAN.md`.

| Skrip | Tujuan |
|---|---|
| `manual_tts.py` | Mencoba edge-tts; audio disimpan di direktori sementara sistem dan lokasinya dicetak, bukan di repo. |
| `manual_gemini_file.py` | Mengunggah dan menganalisis `Artikel.pdf` yang berada di sebelah skrip menggunakan Gemini. |
| `manual_router.py` | Mencoba klasifikasi pesan melalui router. |
| `manual_context_manager.py` | Mencoba rangkaian pesan melalui router dan context manager. |
| `manual_list_models.py` | Meminta daftar model yang tersedia pada akun Gemini. |
| `depth_live_compare.py` | Phase 280A: 16 pertanyaan sehari-hari lewat pipeline produksi nyata; mengukur diagram ASCII, code block, tabel, artifact, ask_user per jawaban. Jalankan sekali dengan `AI_DEPTH_POLICY=legacy` dan sekali dengan `rich`. |
| `depth_nonincognito_probe.py` | B1: jalur NON-incognito (tool ask_user tersedia) dengan SQLite :memory: kosong; mengukur ask_user, artifact, dan isi quiz per jawaban. Gemini nyata. |
| `phase310_live_probe.py` | Phase 310: Mode Explain, Side Chat /btw, dan blok `calc` dengan Gemini nyata + SQLite :memory: kosong (12 pemeriksaan PASS/FAIL). |
| `phase310_calc_adherence.py` | Phase 310: kepatuhan protokol blok `calc` di 6 pertanyaan (4 hitungan, 2 kontrol); model valid disimpan untuk dievaluasi mesin frontend. |

Isi eksperimen lama dipertahankan selain shim import dan lokasi output TTS. Kompatibilitas alur dan parameter skrip manual dengan API aplikasi saat ini belum diverifikasi.
