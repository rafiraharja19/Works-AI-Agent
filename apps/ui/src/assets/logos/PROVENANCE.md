# PROVENANCE logo pihak ketiga (Fase 30.5)

Aturan: setiap berkas di `assets/logos/` dan setiap id di `KNOWN_PROVIDER_LOGOS` (`components/provider-logo.tsx`) wajib punya baris di tabel ini. Logo hanya dari sumber resmi penyedia (halaman brand/press kit atau repo resmi). Provider tanpa logo resmi memakai ikon generik netral.

## Dasar keputusan
Pemilik memilih opsi B (2026-12-09, sumber: jawaban pemilik di item papan 90): logo resmi untuk semua penyedia dengan anggapan pemakaian referensial (nominative). Alasan: aplikasi tidak diperjualbelikan dan tidak dipublikasikan, hanya untuk pemakaian pribadi. Risiko: ketentuan brand penyedia yang tidak eksplisit (ditandai RISIKO di tabel) tidak diverifikasi hukum.

**WAJIB TINJAU ULANG lisensi/ketentuan semua logo di sini sebelum rilis publik atau distribusi apa pun.**

## Sumber kedua: repo Orca
Pemilik menyetujui repo Orca (https://github.com/stablyai/orca, lisensi MIT, SHA unduhan `7189ec2b5e7b99a7bf9326b764ab99a8bd117c98`) sebagai sumber desain kedua dan memintanya jadi sumber logo, berwarna lebih dulu. Aset Orca adalah ikon agen/akun (bukan paket brand penyedia); merek aslinya tetap milik tiap penyedia. Orca tidak memuat logo groq, deepseek, lmstudio, cerebras, together, fireworks, llamacpp, jan, vllm (ikon generik); `ollama` dan `openrouter` tetap dari sumber resmi masing-masing (tidak ada di Orca).

## Status
Logo berwarna (anthropic, gemini, mistral) membawa warna merek di berkasnya; ini aset, bukan gaya komponen (folder `assets/logos/` tidak dipindai penjaga hex karena penjaga hanya membaca `.ts/.tsx`). Monokrom (openai, xai, ollama, openrouter) memakai `currentColor`. Penyedia tanpa logo memakai ikon generik; pasang logo baru dengan menaruh berkas di folder ini, mendaftarkannya di `OFFICIAL_LOGOS`, dan menambah baris di sini.

| Penyedia (id) | Berkas/asal | URL sumber | Lisensi/ketentuan | Tanggal unduh | Perubahan |
|---|---|---|---|---|---|
| gemini | `gemini.png` (berwarna, 64x64) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/shared/agent-icons/gemini.png | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik penyedia | 2026-12-09 | salin apa adanya (ikon agen Gemini CLI) |
| openai | `openai.svg` (monokrom currentColor) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/components/status-bar/accounts/provider-icons.tsx (`OpenAIIcon`) | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik penyedia | 2026-12-09 | path JSX -> berkas SVG, viewBox 0 0 24 24 |
| anthropic | `anthropic.svg` (berwarna #D97757) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/docs/assets/claude-logo.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik penyedia | 2026-12-09 | hapus komentar XML (teks komentar bocor ke `textContent`) |
| ollama | `ollama.svg` | https://raw.githubusercontent.com/ollama/ollama/HEAD/docs/favicon.svg (repo resmi `ollama/ollama`, `docs/favicon.svg`) | Repo berlisensi MIT (kode); ketentuan merek/logo tidak eksplisit, RISIKO: tinjau ulang | 2026-12-09 | hapus width/height, `fill="white"` -> `currentColor` |
| openrouter | `openrouter.svg` | https://openrouter.ai/brand/logos/transparent/glyph/svg/glyph-ink.svg (halaman brand resmi https://openrouter.ai/brand) | Ketentuan tidak ditemukan eksplisit di halaman; RISIKO: tinjau ulang | 2026-12-09 | hapus width/height, `fill="#03080A"` -> `currentColor` |
| groq | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| deepseek | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| mistral | `mistral.png` (berwarna, 64x64) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/shared/agent-icons/mistral-vibe.png | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik penyedia | 2026-12-09 | salin, ganti nama (ikon agen Mistral Vibe) |
| xai | `xai.svg` (monokrom currentColor) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/components/agent/icons/agent-icon-glyphs.tsx (`GrokIcon`) | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik penyedia | 2026-12-09 | path JSX -> berkas SVG, viewBox 0 0 35 33; tanda Grok dipakai untuk xAI |
| lmstudio | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| cerebras | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| together | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| fireworks | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| llamacpp | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| jan | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| vllm | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
