# Skrip manual backend

Skrip di direktori ini memanggil layanan **NYATA** (Gemini, Supabase, atau edge-tts), dengan konfigurasi `.env` asli aplikasi untuk layanan yang memerlukannya. Jalankan hanya secara manual ketika memang ingin memanggil layanan tersebut. Skrip ini tidak dikumpulkan atau dijalankan oleh `run_offline_tests.py` dan bukan bagian dari gate audit backend.

Jalankan dari `Backend/ai/`; shim pada awal setiap skrip menambahkan direktori modul aplikasi ke `sys.path`:

```text
python scripts/manual/manual_tts.py
python scripts/manual/manual_gemini_file.py
python scripts/manual/manual_rag.py
python scripts/manual/manual_router.py
python scripts/manual/manual_context_manager.py
python scripts/manual/manual_pipeline.py
python scripts/manual/manual_list_models.py
```

| Skrip | Tujuan |
|---|---|
| `manual_tts.py` | Mencoba edge-tts; audio disimpan di direktori sementara sistem dan lokasinya dicetak, bukan di repo. |
| `manual_gemini_file.py` | Mengunggah dan menganalisis `Artikel.pdf` yang berada di sebelah skrip menggunakan Gemini. |
| `manual_rag.py` | Mencoba retrieval intent dan query Supabase. |
| `manual_router.py` | Mencoba klasifikasi pesan melalui router. |
| `manual_context_manager.py` | Mencoba rangkaian pesan melalui router dan context manager. |
| `manual_pipeline.py` | Mencoba rangkaian pipeline yang mencakup Gemini dan retrieval Supabase bila dibutuhkan. |
| `manual_list_models.py` | Meminta daftar model yang tersedia pada akun Gemini. |
| `depth_live_compare.py` | Phase 280A: 16 pertanyaan sehari-hari lewat pipeline produksi nyata; mengukur diagram ASCII, code block, tabel, artifact, ask_user per jawaban. Jalankan sekali dengan `AI_DEPTH_POLICY=legacy` dan sekali dengan `rich`. |
| `depth_nonincognito_probe.py` | B1: jalur NON-incognito (tool ask_user tersedia) dengan Supabase palsu di memori; mengukur ask_user, artifact, dan isi quiz per jawaban. Gemini nyata. |
| `phase310_live_probe.py` | Phase 310: Mode Explain, Side Chat /btw, dan blok `calc` dengan Gemini nyata + Supabase palsu di memori (12 pemeriksaan PASS/FAIL). |
| `phase310_calc_adherence.py` | Phase 310: kepatuhan protokol blok `calc` di 6 pertanyaan (4 hitungan, 2 kontrol); model valid disimpan untuk dievaluasi mesin frontend. |

Isi eksperimen lama dipertahankan selain shim import dan lokasi output TTS. Kompatibilitas alur dan parameter skrip manual dengan API aplikasi saat ini belum diverifikasi.
