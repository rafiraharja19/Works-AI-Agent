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
| antigravity | `antigravity.png` (berwarna, 64x64) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/shared/agent-icons/antigravity.png | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik penyedia | 2026-12-16 | salin apa adanya (ikon agen Antigravity `agy`, Fase 34.5c) |
| lmstudio | `lmstudio.svg` (monokrom currentColor) | https://raw.githubusercontent.com/lobehub/lobe-icons/HEAD/packages/static-svg/icons/lmstudio.svg (lobe-icons `lmstudio`; situs resmi lmstudio.ai tidak menyediakan SVG logo yang dapat diunduh) | lobe-icons (MIT, Copyright (c) 2023 LobeHub); merek tetap milik LM Studio; RISIKO: tinjau ulang | 2026-12-10 | hapus `<title>`, `width`/`height`/`style`; dipakai di baris LM Studio (Fase 31.4a) |
| cerebras | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| together | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| fireworks | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| llamacpp | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| jan | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |
| vllm | ikon generik `Bot` (lucide) | - (logo resmi tidak tersedia terunduh) | tidak ada logo dipakai; tinjau di rilis | - | - |

## Produk dan layanan pihak ketiga (perluasan pemilik 2026-12-09)
Logo untuk MCP, plugin, konektor, kartu Connect, dan layanan. Sanitasi seragam: hapus komentar XML, `<title>`, atribut `width`/`height`/`style`/`role`/`id`/`class`; tanpa `<script>`, `on*`, `<foreignObject>`, `href`, `<image>`, `<style>` (dijaga `provider-logo-provenance.test.ts`). Claude Code memakai `anthropic.svg` dan Codex memakai `openai.svg` (tanpa berkas baru); Google Drive memakai `google-drive-icon.tsx` yang sudah ada. Tanpa logo resmi (ikon generik): Brave Search memakai logo Brave browser; id `claude`/`openclaw`/`hermes` di developer-section: openclaw dan hermes dari ikon agen Orca.

| Produk (id) | Berkas/asal | URL sumber | Lisensi/ketentuan | Tanggal unduh | Perubahan |
|---|---|---|---|---|---|
| chrome | `chrome.svg` (berwarna) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/assets/browser-brands/chrome.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam |
| edge | `edge.svg` (berwarna) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/assets/browser-brands/edge.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam |
| firefox | `firefox.svg` (berwarna) | https://github.com/mozilla/protocol-assets/blob/916694f6f6d822289f0f66c3dd4684aee218497e/logos/firefox/browser/logo.svg (repo resmi Mozilla `mozilla/protocol-assets`, `logos/firefox/browser/logo.svg`) | Repo berlisensi MPL-2.0 (aset desain Mozilla), tetapi logo/nama Firefox adalah merek dagang Mozilla (kebijakan merek: https://www.mozilla.org/foundation/trademarks/policy/); dipakai referensial untuk menunjuk browser Firefox, hanya pemakaian pribadi (opsi B). RISIKO: tinjau ulang sebelum rilis publik | 2026-12-17 | hapus width/height; id internal diberi awalan `firefox-` (unik antar SVG inline) |
| brave | `brave.svg` (berwarna) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/assets/browser-brands/brave.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam |
| gitlab | `gitlab.svg` (berwarna) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/assets/connector-brands/gitlab.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam; <style> kelas diubah jadi atribut fill |
| notion | `notion.svg` (berwarna) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/assets/connector-brands/notion.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam |
| playwright | `playwright.svg` (berwarna) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/assets/connector-brands/playwright.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam |
| slack | `slack.svg` (berwarna) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/assets/connector-brands/slack.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam |
| supabase | `supabase.svg` (berwarna) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/assets/connector-brands/supabase.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam |
| google | `google.svg` (berwarna) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/assets/connector-brands/google.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam |
| gmail | `gmail.svg` (berwarna) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/renderer/src/assets/google-products/gmail.svg | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam |
| hermes | `hermes.png` (berwarna, PNG) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/shared/agent-icons/hermes.png | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | salin apa adanya |
| openclaw | `openclaw.png` (berwarna, PNG) | https://github.com/stablyai/orca/blob/7189ec2b5e7b99a7bf9326b764ab99a8bd117c98/src/shared/agent-icons/openclaw.png | Repo Orca (`stablyai/orca`) berlisensi MIT, Copyright (c) 2026 Lovecast Inc.; merek tetap milik pemiliknya | 2026-12-09 | salin apa adanya |
| github | `github.svg` (monokrom currentColor) | https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/github.svg | simple-icons (CC0 1.0); merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam; tambah fill="currentColor" pada root |
| telegram | `telegram.svg` (monokrom currentColor) | https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/telegram.svg | simple-icons (CC0 1.0); merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam; tambah fill="currentColor" pada root |
| whatsapp | `whatsapp.svg` (monokrom currentColor) | https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/whatsapp.svg | simple-icons (CC0 1.0); merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam; tambah fill="currentColor" pada root |
| linear | `linear.svg` (monokrom currentColor) | https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/linear.svg | simple-icons (CC0 1.0); merek tetap milik pemiliknya | 2026-12-09 | sanitasi seragam; tambah fill="currentColor" pada root |
| tavily | `tavily.svg` (berwarna) | https://raw.githubusercontent.com/lobehub/lobe-icons/master/packages/static-svg/icons/tavily-color.svg | lobe-icons (MIT, Copyright (c) 2023 LobeHub); merek milik Tavily; RISIKO: tinjau ulang | 2026-12-09 | sanitasi seragam |
| ponytail (bukan penyedia model) | `ponytail.svg` (monokrom currentColor, bagian putih `fill=none`) | https://raw.githubusercontent.com/DietrichGebert/ponytail/HEAD/assets/logo-dark.svg (logo resmi repo `DietrichGebert/ponytail`) | Repo MIT, Copyright (c) 2026 DietrichGebert; merek/ilustrasi tetap milik pemiliknya; RISIKO: tinjau ulang | 2026-12-10 | hapus XML/DOCTYPE/namespace serif, bulatkan koordinat ke bilangan bulat (86 KB menjadi 47 KB), isi hitam `currentColor`, isi putih `none` (terbaca di tema terang dan gelap) |
| docker (bukan penyedia model; pemeriksaan Docker di Diagnostics, Fase 32.4) | `docker.svg` (monokrom currentColor) | https://raw.githubusercontent.com/simple-icons/simple-icons/master/icons/docker.svg (simple-icons `docker`; situs resmi Docker tidak menyediakan SVG tunggal yang dapat diunduh) | simple-icons (CC0-1.0); merek tetap milik Docker, Inc.; RISIKO: tinjau ulang | 2026-12-11 | hapus `<title>` dan `role`, tambah `fill="currentColor"` |
| tailscale (bukan penyedia model; pemeriksaan Tailscale serve di Diagnostics, Fase 32.4) | `tailscale.svg` (monokrom currentColor) | https://raw.githubusercontent.com/simple-icons/simple-icons/master/icons/tailscale.svg (simple-icons `tailscale`; situs resmi Tailscale tidak menyediakan SVG tunggal yang dapat diunduh) | simple-icons (CC0-1.0); merek tetap milik Tailscale Inc.; RISIKO: tinjau ulang | 2026-12-11 | hapus `<title>` dan `role`, tambah `fill="currentColor"` |
| caveman (bukan penyedia model) | `caveman.svg` (berwarna, seni piksel) | https://raw.githubusercontent.com/JuliusBrussee/caveman/HEAD/docs/assets/dancing-rock.svg (maskot Caveman Rock di repo resmi `JuliusBrussee/caveman`; repo tidak punya berkas logo SVG lain) | Repo Apache-2.0; merek/ilustrasi tetap milik pemiliknya; RISIKO: tinjau ulang | 2026-12-10 | hapus deklarasi XML, `<title>`, `width`/`height` |
| powershell (shell terminal, Fase 33.4) | `powershell.svg` (berwarna biru) | https://raw.githubusercontent.com/vscode-icons/vscode-icons/master/icons/file_type_powershell.svg | Repo `vscode-icons` berlisensi MIT; merek PowerShell tetap milik Microsoft | 2026-12-13 | inline `<stop>` agar bebas `href=`, awalan id `ps-` unik, viewBox `0 0 32 32` |
| git (Git Bash terminal, Fase 33.4) | `git.svg` (berwarna #F05032) | https://raw.githubusercontent.com/simple-icons/simple-icons/master/icons/git.svg | simple-icons (CC0-1.0); merek Git tetap milik pemiliknya | 2026-12-13 | hapus `<title>` dan `role`, tambah `fill="#F05032"` |
| wsl (WSL Ubuntu terminal, Fase 33.4) | `wsl.svg` (berwarna #E95420) | https://raw.githubusercontent.com/simple-icons/simple-icons/master/icons/ubuntu.svg | simple-icons (CC0-1.0); merek Ubuntu tetap milik Canonical Ltd. | 2026-12-13 | hapus `<title>` dan `role`, tambah `fill="#E95420"` |

## Hash berkas (SHA-256)

Dijaga tes `provider-logo-provenance.test.ts`: berkas yang berubah tanpa memperbarui hash ini membuat tes gagal. Id internal `notion.svg` dan `supabase.svg` diberi awalan (`notion-`, `supabase-`) agar unik saat banyak logo di-inline (Fase 30.9d, R9).

| Berkas | SHA-256 |
|---|---|
| `anthropic.svg` | 2312d4cf7a1f1ee4f71c495eb96200aa1fe19712405346cd0a61325f53299acc |
| `antigravity.png` | 837e7b113fba39a6258cb43db6b69a5548688912ffeac1dccad213d9ff537db3 |
| `brave.svg` | bf2b34b8272cdddbc0fa193ac603a62c8a2c18333602f6c1935414fa7d772e2a |
| `caveman.svg` | 01ebd0a45c408ea1a3a81630ed1efe321b302f160c5c474b78afe75997240625 |
| `docker.svg` | 6f9f4f8e3f9d3a8849bc6fd80df34bd1422eab183ade1ae09d0365793d114652 |
| `chrome.svg` | 2ec8efc9d79d4408eb462846de63abc2eaed93766cb6c3db6c002ce5eadf4a80 |
| `edge.svg` | 257a926f020ab34007c81ef49ed905233246297d718bf3ede9953075f7951e0a |
| `firefox.svg` | c65263e8bd6a0ca79c432efbefe7ff255283f08e47415daa97cfc8c13fac15cd |
| `gemini.png` | 69ddb188bf3705889bd16c26f945efc878556cb5ae926a645fd33b3ec8e053ab |
| `git.svg` | a9c42466568603e54aa238db3e49292ae35fa94d12f966989395b7a24b204f62 |
| `github.svg` | d91e4793fea55165b9b125cf3ee7cc11e708e5accbc44409d5eb01a2403069bb |
| `gitlab.svg` | 2d64938fe60b5bbbf0558133cdd24bec3d015cbf6f5f780e48208e467c8075ff |
| `gmail.svg` | 83f1a541b90a8bddf271713ec76e976b45cce56ee0e1a65bd9ed16d16f4deabd |
| `google.svg` | fc6f20c2f91e7da3ebf423a4ed710cc6ca05c0f5cc0f1b6382774b5409b5f541 |
| `hermes.png` | e98359f8ebfc411aa0162fcacf8cd02bd20cd349ece9840c503995bc2f0ee793 |
| `linear.svg` | 9a58c7a722b588072b0b73481724b3549433b1af55f91d09600c7659e6d7b098 |
| `lmstudio.svg` | ad99e1e9bf3baef6a3d67b556be066884aab7f77650fecb9539760f7f1d3c15f |
| `mistral.png` | 629301790349c8423505f8ddc0ae28c2c3bd395a6d6e6da5b13ed4d71bde5a3d |
| `notion.svg` | f164719bbe30c58594afe922dbbf8948f89808d512c3bec897ae0e593da85860 |
| `ollama.svg` | af708d8510fa281bc290069738e03e242342e536a7350aeb133550038f1d9251 |
| `openai.svg` | 8a3af17290014c4b3a5f31ec29ade444fa64980748c14a44222e00795539cd7f |
| `openclaw.png` | cedce9c78ad63f8a0b69bd3441cf7ae9d6934c0faa7a1052ab921374727bddce |
| `openrouter.svg` | 078468cbd62d2c2a0f2dd71cd64c00e4fb5ab83d4266856abfe3c64904c32d3b |
| `playwright.svg` | 015ccccfd224bfe99f05bb0f6bdb861c453b13fa801af333b90ce70c75e224a2 |
| `ponytail.svg` | bea2e20665dfec1f4712d4fa8705bc0dee6b6cc735968cd1f4a4f84daa7cc178 |
| `powershell.svg` | b944f4a1673acbbd9a9f3a3d10cfabc5c97b3ed114d165ad88035fcbed509dba |
| `tailscale.svg` | 52468def40ccdea247da4f1699cd2aca401675017c6c9722a9b6072d0702c643 |
| `slack.svg` | 435cd04a0887da397ad37797bd559fb45bb165347788849cf3186820180e3cd3 |
| `supabase.svg` | 8f70a4192b84a61519a955b227fd3e2099194fb7872ece7c6fb8ce803d79fa75 |
| `tavily.svg` | a33cbf157f0fac026a02ec8b2a383310eba7b1754b3fcccfda277f4b6f7fe26c |
| `telegram.svg` | 85cfc7e6900fe9266a9b3031d6e8e9d6536850e0c2ba62cbd2dadc275c747d16 |
| `whatsapp.svg` | 3710522190dfaf104f7c83742df2031d92f313c111fd34ea33e1cc88dc12b5f1 |
| `wsl.svg` | ad64d0329f6ffafe7186bc29c2274b230103e27af1bb12fbb9da4ddf22212fc8 |
| `xai.svg` | 7950e5dc5ecfc0a3271d4de34fe847ac30ef512a9a3721adafc36d78fdd06fb0 |
