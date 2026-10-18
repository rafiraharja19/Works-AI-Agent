# Docs — baca ini PERTAMA (pintu masuk dokumentasi backend)

Dokumen adalah titik awal setiap AI agent dan pengembang: **baca dokumen dulu, baru buka kode.** Peta di bawah menunjukkan file mana
yang memuat apa, sehingga struktur dan lokasi logika dapat ditemukan tanpa menelusuri 50+ modul satu per satu.

## Aturan wajib: ubah kode → ubah dokumen (dalam commit yang SAMA)

Setiap perubahan pada hal berikut WAJIB disertai pembaruan dokumen yang tertera, sebelum commit:

| Jika kamu mengubah… | Perbarui… |
|---|---|
| Menambah/menghapus/mengganti nama modul di `Backend/ai/*.py` | `Docs/code-map.md` (satu baris per modul) |
| Menambah/mengubah/menghapus endpoint (path, method, auth, status galat) | `Docs/api-endpoints.md` + `Docs/error-handling.md` |
| Menambah/mengubah/menghapus variabel environment (`os.getenv`, `_env_number`) | `Docs/environment.md` (+ `Docs/deployment.md` bila wajib di produksi) |
| Alur chat/streaming, konkurensi, artifact, tools | `Docs/architecture.md` (+ dokumen domain di peta bawah) |
| Intent/routing/pemilihan model | `Docs/routing.md`, `Docs/gemini-client.md` |
| Prompt, planner, gaya jawaban, quality gate | `Docs/prompt-engineering.md`, `Docs/response-guidance.md`, `Docs/quality-gate.md` |
| Akses data, RLS, tabel yang disentuh backend | `Docs/database.md`, `Docs/security-model.md` |
| Autentikasi/otorisasi, batas kepercayaan | `Docs/auth.md`, `Docs/security-model.md` |
| Cara build/start/deploy | `Docs/deployment.md`, `README.md` |
| Perilaku baru yang berisiko (rollout/canary) | `Docs/rollout-runbook.md` |

**Diagram Mermaid:** jika perubahan mengubah alur kode, urutan pemanggilan, dependensi antar-modul, atau relasi tabel, diagram Mermaid di dokumen terkait WAJIB ikut diubah (commit yang sama):

| Jika alur ini berubah… | Ubah diagram di… |
|---|---|
| Pipeline chat/streaming, konkurensi, artifact | `Docs/architecture.md` |
| Intent, kelas tugas, pemilihan model | `Docs/routing.md` |
| Validasi token, cache, policy | `Docs/auth.md` |
| Retrieval/RAG, jendela waktu | `Docs/rag.md` |
| Tabel/foreign key (migrasi di repo database) | `Docs/database.md` (`erDiagram`) |
| Pause/resume, aksi approve | `Docs/conversation.md`, `Docs/task-buddy-flow.md` |
| Batas kepercayaan | `Docs/security-model.md` |

**Penegakan otomatis:** `Backend/ai/test_docs_sync.py` (bagian dari gate `run_offline_tests.py`) GAGAL bila ada modul aplikasi yang
tidak tercatat di `code-map.md`, endpoint yang tidak tercatat di `api-endpoints.md`, variabel environment yang tidak tercatat di
`environment.md`, atau tautan dokumen di peta yang rusak. Test hanya memeriksa keberadaan; **isi** dokumen tetap tanggung jawab
pengubah kode. Jangan menambah entri kosong hanya agar test lulus: tulis perannya.

Perubahan skema database (repo `tasku-buddy-database`) memengaruhi `Docs/database.md` dan `Docs/security-model.md` di repo ini.

## Peta dokumen

| Butuh tahu… | Baca |
|---|---|
| Struktur modul, siapa memanggil siapa | [code-map.md](code-map.md) |
| Daftar endpoint, auth, status galat | [api-endpoints.md](api-endpoints.md) |
| Variabel environment (default, arti) | [environment.md](environment.md) |
| Batas kepercayaan, tabel yang dapat ditulis klien | [security-model.md](security-model.md) |
| Arsitektur menyeluruh, jalur streaming, konkurensi, artifact | [architecture.md](architecture.md) |
| Auth Bearer, cache token, policy | [auth.md](auth.md) |
| Skema database dan akses data | [database.md](database.md) |
| Klasifikasi intent & pemilihan model | [routing.md](routing.md) |
| Konteks percakapan & ringkasan | [context-manager.md](context-manager.md), [conversation.md](conversation.md) |
| RAG agenda/tugas/kalender | [rag.md](rag.md) |
| Prompt & gaya jawaban | [prompt-engineering.md](prompt-engineering.md), [response-guidance.md](response-guidance.md), [response-segments.md](response-segments.md) |
| Quality gate, sitasi, verifikasi | [quality-gate.md](quality-gate.md), [web-search-citations.md](web-search-citations.md) |
| Klien Gemini, fallback, tools | [gemini-client.md](gemini-client.md), [ai.md](ai.md) |
| Berkas (ekstraksi, penyimpanan, unggahan) | [file-extraction.md](file-extraction.md), [file-processing.md](file-processing.md) |
| Memori akun | [account-memory.md](account-memory.md) |
| Alur Task Buddy | [task-buddy-flow.md](task-buddy-flow.md) |
| Galat & kode status | [error-handling.md](error-handling.md) |
| Deploy, start command, lock dependency | [deployment.md](deployment.md) |
| Kapasitas, uji beban, ukuran executor | [capacity.md](capacity.md) |
| Rollout/canary & verifikasi live | [rollout-runbook.md](rollout-runbook.md), [live-verification-runbook.md](live-verification-runbook.md) |

## Alur kerja agent (ringkas)
1. Baca `Docs/README.md` ini → `code-map.md` → dokumen domain yang relevan.
2. Ikuti `AGENT.md` dan `CLAUDE.md` (Bahasa Indonesia, git dipegang Claude, gate verifikasi).
3. Ubah kode **dan** dokumen yang tertera di tabel aturan di atas.
4. Jalankan gate: `python -m compileall -q Backend/ai` lalu `cd Backend/ai && python run_offline_tests.py` (dan `--reverse`).
