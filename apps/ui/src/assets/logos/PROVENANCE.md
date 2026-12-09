# PROVENANCE logo pihak ketiga (Fase 30.5)

Aturan: setiap berkas di `assets/logos/` dan setiap id di `KNOWN_PROVIDER_LOGOS` (`components/provider-logo.tsx`) wajib punya baris di tabel ini. Logo hanya dari sumber resmi penyedia (halaman brand/press kit atau repo resmi). Provider tanpa logo resmi memakai ikon generik netral.

## Dasar keputusan
Pemilik memilih opsi B (2026-12-09, sumber: jawaban pemilik di item papan 90): logo resmi untuk semua penyedia dengan anggapan pemakaian referensial (nominative). Alasan: aplikasi tidak diperjualbelikan dan tidak dipublikasikan, hanya untuk pemakaian pribadi. Risiko: ketentuan brand penyedia yang tidak eksplisit (ditandai RISIKO di tabel) tidak diverifikasi hukum.

**WAJIB TINJAU ULANG lisensi/ketentuan semua logo di sini sebelum rilis publik atau distribusi apa pun.**

## Status
Hanya `ollama` dan `openrouter` mendapat logo resmi: sumber resmi lain tidak dapat diunduh langsung (halaman brand 404/403, hanya zip lewat browser, atau tanpa aset SVG di repo resmi). Sisanya ikon generik; pasang logo resmi nanti dengan menaruh SVG `currentColor` di folder ini, mendaftarkannya di `OFFICIAL_LOGOS`, dan menambah baris di sini.

| Penyedia (id) | Berkas/asal | URL sumber | Lisensi/ketentuan | Tanggal unduh | Perubahan |
|---|---|---|---|---|---|
| gemini | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| openai | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| anthropic | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| ollama | `ollama.svg` | https://raw.githubusercontent.com/ollama/ollama/HEAD/docs/favicon.svg (repo resmi `ollama/ollama`, `docs/favicon.svg`) | Repo berlisensi MIT (kode); ketentuan merek/logo tidak eksplisit, RISIKO: tinjau ulang | 2026-12-09 | hapus width/height, `fill="white"` -> `currentColor` |
| openrouter | `openrouter.svg` | https://openrouter.ai/brand/logos/transparent/glyph/svg/glyph-ink.svg (halaman brand resmi https://openrouter.ai/brand) | Ketentuan tidak ditemukan eksplisit di halaman; RISIKO: tinjau ulang | 2026-12-09 | hapus width/height, `fill="#03080A"` -> `currentColor` |
| groq | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| deepseek | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| mistral | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| xai | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| lmstudio | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| cerebras | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| together | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| fireworks | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| llamacpp | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| jan | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| vllm | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
