# 25.1 Preset model gratis (KL-6)
- Status: menunggu koordinator
- Diperbarui: 2026-11-25 08:55 WIB (sesi worker 25.1, Antigravity)
- Branch / worktree: fase-25-1-preset-gratis di D:\Works-AI-Agent\fase-25-1-preset-gratis
- Langkah terakhir selesai: audit mini loader 22.2-a, verifikasi dokumentasi resmi OpenRouter (:free) dan Nous Portal (2026-11-25), pembaruan tabel sumber di docs/design/verifikasi-preset-provider.md; unittest 30/30 OK; run_offline_tests.py 5332/5333 (1 kegagalan pra-ada di main: test_memory_curator.py akibat jam NOW=2026-10-25 > 30 hari dari 2026-11-25)
- Langkah berikutnya: menunggu arahan koordinator (lanjut commit + buka PR 25.1 dengan catatan kegagalan pra-ada, atau tunggu fix-* test_memory_curator.py merge ke main)
- Menunggu: keputusan koordinator terkait gerbang run_offline_tests.py (test_memory_curator.py pra-ada di main)
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 baris 25.1 (asal 22.2-a2, KL-6 disetujui 2026-11-20)
- Bahan: docs/design/verifikasi-preset-provider.md, services/agent/catalog/provider_presets.json
- Aturan khusus alur: hanya data + dokumen; tidak mengubah provider_presets.py atau routers/providers.py; yang tidak terverifikasi tidak dimasukkan

## Catatan
- OpenRouter (`openrouter`) sudah ada di `services/agent/catalog/provider_presets.json` sejak 22.2-a dengan `free_tier: true`; seluruh field (`base_url`, `key_page_url`, syarat tier gratis `:free` & `openrouter/free`) diverifikasi ulang pada 2026-11-25 beserta 12 model gratis pendukung tool calling dari `https://openrouter.ai/api/v1/models`.
- Nous Portal tidak dimasukkan ke `provider_presets.json`: `base_url` (`https://inference-api.nousresearch.com/v1`) terverifikasi, tetapi dokumen resmi Nous Portal (`portal.nousresearch.com/compare/openrouter`, `/compare/together-ai`, `/compare/fireworks-ai`) menyatakan API key dibuat setelah menambah kredit atau memulai paket (Stripe) dan menagih kredit pay-as-you-go, serta `/api-keys` tertahan HTTP 429 Vercel Security Checkpoint (`robots.txt` Disallow).
- Bila pemilik tetap ingin menambah preset Nous Portal dengan `free_tier: false` dan `key_page_url: "https://portal.nousresearch.com"`, dapat ditambahkan lewat revisi PR sebelum merge.
- Gerbang penuh run_offline_tests.py gagal 1/5333 pada test_memory_curator.ApiTests.test_settings_and_merge_decisions (services/agent/test_memory_curator.py:16,287-291, AssertionError: 0 != 1) karena NOW di-hardcode 2026-10-25 sehingga pada 2026-11-25 (> 30 hari) memory_curator.run(manual=True) mengarsipkan memori sebelum _propose_merges; bereproduksi terisolasi (-k memory_curator: 1/28 gagal) tanpa ada perubahan kode di cabang ini.
