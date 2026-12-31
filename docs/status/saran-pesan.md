# Status: saran pesan berikutnya (38.2q, 38.2r)

- **Tahap:** audit, mockup, dan draf rencana selesai 2026-12-30. **Disetujui pemilik** 2026-12-30 dan dimasukkan ke PLAN.
- **Rencana:** [rencana-saran-pesan.md](../design/rencana-saran-pesan.md)
- **Mockup:** [mockup-saran-pesan.html](../design/mockup-saran-pesan.html)
- **38.2q 🔒 (backend):** selesai dan di-merge (#1241). `next_prompt.py`, rute `POST /api/conversations/{id}/next-prompt`, setelan `suggest_next_message` (bawaan menyala), izin web remote.
- **Uji mutu §7: LULUS** (2026-12-30): saran masuk akal 28/29 menurut juri (24/29 pada bacaan ulang), percakapan selesai yang tetap diberi saran 1/11; biaya nyata US$0,0037. Bawaan sakelar tetap menyala. Rincian: [hasil-uji-saran-pesan.md](../design/hasil-uji-saran-pesan.md).
- **Uji karangan (lanjutan 38.2q): TIDAK LULUS** (2026-12-30): karangan 13/31 pada contoh baru dan 17/60 gabungan (batas 5%); perubahan prompt tidak mengurangi karangan. Tidak ada saran berguna hilang, 0/19 percakapan selesai bocor. Branch `saran-tanpa-karangan`. Rincian dan usul: [hasil-uji-saran-karangan.md](../design/hasil-uji-saran-karangan.md).
- **Aturan "Works sedang bertanya" (kode): putar ulang TIDAK LULUS** (2026-12-30): karangan 1/12 pada contoh baru, 2/36 gabungan (batas 5%), turun dari 17/60; 9 saran tanpa karangan ikut hilang. Aturan tetap dipasang; keputusan lanjut ada pada koordinator.
- **Balasan terstruktur: uji ulang TIDAK LULUS** (2026-12-30): karangan 4/36 pada 60 contoh baru, 10/64 gabungan; 16 dari 75 saran benar hilang; lebih buruk daripada prompt sebelumnya. PR #1253 ditahan; saran: kembalikan ke `c4085fd95`. Menunggu keputusan pemilik.
- **Model lebih kuat: selesai diuji** (2026-12-31): karangan jelas 1/41 untuk `gemini-3.5-flash-lite` (tetapi hanya 41/105 saran tampil) lawan 6/80 untuk 3.1; `gemini-3.6-flash` 17 dari 18 lewat 8 detik. Saran agen: kirim fitur mati secara bawaan. Menunggu keputusan pemilik; PR #1253 belum di-merge.
- **Untuk 38.2r:**
  - Panggil rute sesudah stream ditutup, bukan saat frame `done`: run masih terhitung aktif sampai judul selesai, dan selama itu hasilnya `null`.
  - Antrean pesan lanjutan chat non-Bot ada di browser; server tidak melihatnya. Jangan minta saran bila antrean itu berisi.
  - Buang hasil bila jawaban terakhir sudah berganti atau kolom tulis sudah diisi.
  - Jangan pernah mengirim saran otomatis: isinya bisa dipengaruhi konten luar di jawaban sebelumnya.
- **38.2r (UI):** selesai dan di-merge (#1246). Logika di `composer-suggestion.tsx`; bukti Electron `apps/desktop/test/38-2r-saran-interaksi.mjs` (51 cek lolos, model tiruan), gambar di `docs/design/screenshots/saran-composer/`.
- **Batas yang diketahui:** pemeriksaan bahasa di saringan hanya membedakan Indonesia dan Inggris. Web remote tidak boleh membaca `ui-settings`, jadi tetap mengirim permintaan saat sakelar mati; server menjawab `null` tanpa memanggil model. Saran hanya muncul untuk giliran yang selesai selama aplikasi berjalan (muat ulang menghilangkannya).

## Handoff 2026-12-31 (task_f8605d84d501, berhenti karena batas compact)

Keputusan pemilik 2026-12-31: di 1.13.2 saran pesan **mati** sejak awal, bisa dinyalakan di Settings › Chat. Keputusan lain: chat Claude Code dan Codex nanti memakai saran agennya sendiri (mengganti SP-2), setelah agen bisa dipilih di chat (paling cepat setelah 37.7), bukan di 1.13.2. Keduanya menggantikan baris di atas yang menyebut "bawaan menyala" atau "menunggu keputusan".

**Sudah:** bawaan `suggest_next_message` mati (backend, UI); rute baru `GET /api/ui-settings/suggest-next-message` (hanya `{enabled}`, masuk allowlist web remote) sehingga web remote tidak lagi meminta saran saat mati; tes diperbarui. Lolos: `test_next_prompt`, `test_docs_sync`, `test_repo_hygiene`, `test_remote_access` (92), `test_b3_data` (26), `test_route_inventory` (3), Vitest `composer-suggestion` + `chat-section` (29).

**Belum:**
1. Typecheck dan lint `@works/ui`.
2. Bangun UI (`npm run build -w @works/ui`; `rtk vite build` gagal: vite tidak ada di PATH), lalu `node apps/desktop/test/38-2r-saran-interaksi.mjs <folder>`. Satu run sudah dilakukan di atas `dist` **lama** dan banyak GAGAL; itu tidak membuktikan apa pun, jalankan ulang.
3. Dokumen: `rencana-saran-pesan.md` (§2 memakai commit Orca di bawah; akhir §5; SP-1 bawaan mati karena karangan di atas batas 5%; SP-2 diganti; §7 baris mutu; irisan baru 38.2z di §7: syarat §4 dan saringan §5 tetap berlaku termasuk diam bila Works bertanya, agen tanpa saran = tanpa saran (tanpa cadangan Fast tasks) kecuali pemilik memutuskan lain, pemakaian dicatat bila agen melaporkannya) dan baris di `rencana-fase-25-34.md` (38.2z sesudah 38.2r dan di daftar urutan).
4. Judul dan isi PR #1253 (sebut rute baru dan allowlist), tunggu `ci-ok`, `worker_done`. Jangan merge.

**Temuan Orca** (`stablyai/orca` @ `b5e71662f51e0f736ce4ec95f6cd97b2e292ee35`, hanya dibaca; path di bawah `src/`):
- Saran bawaan hanya untuk claude dan codex: `shared/native-chat/prompt-suggestions/prompt-suggestion-eligibility.ts:4`.
- Claude: Orca menyalakan opsi CLI `promptSuggestions` (`main/claude/structured/launch/claude-structured-launch-flags.ts` ~123) dan membaca pesan `prompt_suggestion` (`main/claude/structured/turns/claude-open-turn.ts:393-409`), tanpa memilih model. **Dugaan Haiku terbantah** oleh dokumen resmi (code.claude.com/docs/en/interactive-mode.md, "Prompt suggestions"): model sama dengan sesi.
- Codex: `main/codex/structured/turns/codex-composer-predictions.ts:130-140` memanggil `thread/sample` (effort low) tanpa parameter model; ikut model thread adalah kesimpulan, tidak pasti dari kode. Butuh Codex >= 0.164.
- Agen lain (sidecar, bawaan mati): urutan claude, codex, antigravity, opencode, grok. Claude `haiku` (`main/native-chat/prompt-suggestions/prompt-suggestion-sidecar-cli-env.ts:53-55`); codex model source-control tersimpan/terdeteksi, cadangan `gpt-5.6-terra`; opencode sama, cadangan bawaan config; antigravity model cepat (`prompt-suggestion-predictor-config.ts:20-34`); grok bawaan agen.

