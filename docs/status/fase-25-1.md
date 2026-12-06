# 25.1 Preset model gratis (KL-6)
- Status: selesai (sebelumnya: PR dibuka, menunggu CI/merge; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-25 (sesi lanjutan worker 25.1)
- Branch / worktree: fase-25-1-preset-gratis di D:\Works-AI-Agent\fase-25-1-preset-gratis
- Langkah terakhir selesai: audit mini loader 22.2-a, verifikasi dokumentasi resmi OpenRouter (:free) dan Nous Portal (2026-11-25), tabel sumber di docs/design/verifikasi-preset-provider.md; main digabung (termasuk perbaikan curator 0dac4e1e); uji terarah 30/30
- Langkah berikutnya: pantau CI PR 25.1; merge hanya dengan izin pemilik
- Menunggu: CI hijau (ci-ok) dan izin merge pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 baris 25.1 (asal 22.2-a2, KL-6 disetujui 2026-11-20)
- Bahan: docs/design/verifikasi-preset-provider.md, services/agent/catalog/provider_presets.json
- Aturan khusus alur: hanya data + dokumen; tidak mengubah provider_presets.py atau routers/providers.py; yang tidak terverifikasi tidak dimasukkan

## Catatan
- OpenRouter (`openrouter`) sudah ada di `services/agent/catalog/provider_presets.json` sejak 22.2-a dengan `free_tier: true`; seluruh field (`base_url`, `key_page_url`, syarat tier gratis `:free` & `openrouter/free`) diverifikasi ulang pada 2026-11-25 beserta 12 model gratis pendukung tool calling dari `https://openrouter.ai/api/v1/models`.
- Nous Portal tidak dimasukkan ke `provider_presets.json`: `base_url` (`https://inference-api.nousresearch.com/v1`) terverifikasi, tetapi dokumen resmi Nous Portal (`portal.nousresearch.com/compare/openrouter`, `/compare/together-ai`, `/compare/fireworks-ai`) menyatakan API key dibuat setelah menambah kredit atau memulai paket (Stripe) dan menagih kredit pay-as-you-go, serta `/api-keys` tertahan HTTP 429 Vercel Security Checkpoint (`robots.txt` Disallow).
- Bila pemilik tetap ingin menambah preset Nous Portal dengan `free_tier: false` dan `key_page_url: "https://portal.nousresearch.com"`, dapat ditambahkan lewat revisi PR sebelum merge.
