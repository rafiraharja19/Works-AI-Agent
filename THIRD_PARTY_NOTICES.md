# Pemberitahuan pihak ketiga

Works memakai perangkat lunak sumber terbuka berikut. Daftar dibuat dari `services/agent/requirements.lock` (Python, seluruh dependensi terkunci)
dan `dependencies` di `apps/ui/package.json` serta `apps/desktop/package.json` (npm, dependensi langsung). Tiap paket tetap tunduk pada
lisensi dan hak cipta pemiliknya; teks lengkap ada di paket masing-masing (folder `*.dist-info/` atau `node_modules/<paket>/LICENSE`).
Runtime bawaan installer: Python (PSF License), Electron (MIT, berikut Chromium dan lisensinya di `LICENSES.chromium.html`).

Dua teks disalin dari proyek lain (Ponytail dan Caveman, bagian akhir berkas ini) dan klasifikasi galat Claude Code diport dari Orca (blok MIT Orca di bawah); selain itu belum ada kode yang disalin dari proyek lain di luar daftar ini (lihat [docs/PROVENANCE.md](docs/PROVENANCE.md)).

## Python (101 paket)

| Paket | Versi | Lisensi |
|---|---|---|
| aiohappyeyeballs | 2.7.1 | Python Software Foundation License |
| aiohttp | 3.14.4 | Apache-2.0 AND MIT |
| aiosignal | 1.4.0 | Apache Software License |
| annotated-doc | 0.0.5 | MIT |
| annotated-types | 0.8.0 | MIT |
| anyio | 4.15.1 | MIT |
| arabic-reshaper | 3.0.1 | MIT |
| asn1crypto | 1.5.1 | MIT License |
| attrs | 26.1.0 | MIT |
| babel | 2.18.0 | BSD-3-Clause |
| beautifulsoup4 | 4.15.0 | MIT License |
| certifi | 2026.7.22 | Mozilla Public License 2.0 (MPL 2.0) |
| cffi | 2.1.1 | MIT-0 |
| charset-normalizer | 3.5.2 | MIT |
| claude-agent-sdk | 0.2.190 | MIT |
| click | 8.5.0 | BSD-3-Clause |
| courlan | 1.4.0 | Apache-2.0 |
| cryptography | 50.0.2 | Apache-2.0 OR BSD-3-Clause |
| cssselect2 | 0.10.1 | BSD License |
| dateparser | 1.4.3 | BSD-3-Clause |
| distro | 1.9.0 | Apache Software License |
| et-xmlfile | 2.0.0 | MIT License |
| fastapi | 0.142.2 | MIT |
| frozenlist | 1.8.0 | Apache-2.0 |
| google-api-core | 2.41.0 | Apache Software License |
| google-auth | 2.60.0 | Apache Software License |
| google-genai | 3.7.0 | Apache-2.0 |
| googleapis-common-protos | 1.75.5 | Apache-2.0 |
| h11 | 0.16.0 | MIT License |
| html5lib | 1.1 | MIT License |
| htmldate | 1.11.0 | Apache-2.0 |
| htmldocx | 0.0.6 | MIT License |
| http-ece | 1.2.2 | MIT |
| httpcore | 1.0.9 | BSD-3-Clause |
| httpcore2 | 2.15.1 | BSD-3-Clause |
| httpx | 0.28.1 | BSD License |
| httpx2 | 2.15.1 | BSD-3-Clause |
| idna | 3.20 | BSD-3-Clause |
| jsonschema | 4.26.0 | MIT |
| jsonschema-specifications | 2025.9.1 | MIT |
| justext | 3.0.2 | BSD-2-Clause |
| lxml | 6.1.3 | BSD-3-Clause |
| lxml-html-clean | 0.4.5 | BSD-3-Clause |
| markdown | 3.10.3 | BSD-3-Clause |
| mcp | 2.3.0 | MIT License |
| mcp-types | 2.3.0 | MIT License |
| multidict | 6.9.1 | Apache License 2.0 |
| openpyxl | 3.1.5 | MIT License |
| opentelemetry-api | 1.45.1 | Apache-2.0 |
| oscrypto | 1.3.0 | MIT License |
| pillow | 12.3.0 | MIT-CMU |
| propcache | 0.5.4 | Apache-2.0 |
| proto-plus | 1.29.0 | Apache Software License |
| protobuf | 7.36.2 | 3-Clause BSD License |
| py-vapid | 1.9.6 | MPL-2.0 (dipakai tanpa modifikasi) |
| pyasn1 | 0.6.4 | BSD-2-Clause |
| pyasn1-modules | 0.4.2 | BSD License |
| pycparser | 3.0 | BSD-3-Clause |
| pydantic | 2.13.5 | MIT |
| pydantic-core | 2.46.5 | MIT |
| pyhanko | 0.37.0 | MIT |
| pyhanko-certvalidator | 0.32.1 | MIT |
| pyjwt | 2.15.1 | MIT |
| pypdf | 6.19.0 | BSD-3-Clause |
| python-bidi | 0.6.11 | GNU Library or Lesser General Public License (LGPL) |
| python-dateutil | 3.0.0 | Apache-2.0 / BSD-3-Clause |
| python-docx | 1.2.0 | MIT License |
| python-dotenv | 1.2.4 | BSD-3-Clause |
| python-multipart | 0.0.32 | Apache-2.0 |
| pytz | 2026.5 | MIT |
| pywin32 | 312 | Python Software Foundation License |
| pywebpush | 2.5.0 | MPL-2.0 (dipakai tanpa modifikasi) |
| pyyaml | 6.0.3 | MIT License |
| referencing | 0.37.0 | MIT |
| regex | 2026.9.29 | Apache-2.0 AND CNRI-Python |
| reportlab | 5.0.1 | BSD License |
| requests | 2.34.2 | Apache Software License |
| rpds-py | 2026.9.1 | MIT |
| six | 1.17.0 | MIT License |
| sniffio | 1.3.1 | MIT License, Apache Software License |
| soupsieve | 2.10 | MIT |
| sqlite-vec | 0.1.9 | MIT License, Apache License, Version 2.0 |
| sse-starlette | 3.5.0 | BSD-3-Clause |
| starlette | 1.7.0 | BSD-3-Clause |
| svglib | 2.3.0 | LGPL-3.0-or-later |
| tenacity | 9.1.4 | Apache Software License |
| tinycss2 | 1.5.1 | BSD License |
| tld | 0.13.2 | MPL-1.1 OR GPL-2.0-only OR LGPL-2.1-or-later (dipakai tanpa modifikasi) |
| trafilatura | 2.0.0 | Apache-2.0 |
| truststore | 0.10.5 | MIT |
| typing-extensions | 4.16.0 | PSF-2.0 |
| typing-inspection | 0.4.4 | MIT |
| tzdata | 2026.5 | Apache-2.0 |
| tzlocal | 5.4.4 | MIT |
| uritools | 6.1.3 | MIT |
| urllib3 | 2.8.0 | MIT |
| uvicorn | 0.54.0 | BSD-3-Clause |
| webencodings | 0.6.1 | BSD License |
| websockets | 15.0.1 | BSD License |
| xhtml2pdf | 0.2.20 | Apache Software License |
| yarl | 1.25.1 | Apache-2.0 |

## npm (52 paket langsung)

| Paket | Versi | Lisensi |
|---|---|---|
| @fontsource-variable/fira-code | 5.3.1 | OFL-1.1 |
| @fontsource-variable/geist | 5.3.1 | OFL-1.1 |
| @fontsource-variable/geist-mono | 5.3.1 | OFL-1.1 |
| @fontsource-variable/inter | 5.3.0 | OFL-1.1 |
| @fontsource-variable/jetbrains-mono | 5.3.0 | OFL-1.1 |
| @fontsource/noto-sans-symbols-2 | 5.3.1 | OFL-1.1 |
| @radix-ui/react-alert-dialog | 1.2.1 | MIT |
| @radix-ui/react-context-menu | 2.4.4 | MIT |
| @radix-ui/react-dialog | 1.3.1 | MIT |
| @radix-ui/react-dropdown-menu | 2.2.1 | MIT |
| @radix-ui/react-popover | 1.3.1 | MIT |
| @radix-ui/react-radio-group | 1.5.1 | MIT |
| @radix-ui/react-slot | 1.5.0 | MIT |
| @radix-ui/react-tooltip | 1.4.1 | MIT |
| @tailwindcss/typography | 0.5.20 | MIT |
| @tailwindcss/vite | 4.3.3 | MIT |
| @tanstack/react-query | 5.104.5 | MIT |
| @tanstack/react-router | 1.170.41 | MIT |
| @tanstack/react-table | 8.21.3 | MIT |
| @types/react-syntax-highlighter | 15.5.13 | MIT |
| @xterm/addon-fit | 0.11.0 | MIT |
| @xterm/xterm | 6.0.0 | MIT |
| browser-image-compression | 2.0.2 | MIT |
| class-variance-authority | 0.7.1 | Apache-2.0 |
| clsx | 2.1.1 | MIT |
| date-fns | 4.4.0 | MIT |
| embla-carousel-react | 8.6.0 | MIT |
| fflate | 0.8.3 | MIT |
| framer-motion | 13.5.1 | MIT |
| jszip | 3.10.2 | (MIT OR GPL-3.0-or-later) |
| katex | 0.18.10 | MIT |
| lucide-react | 0.575.0 | ISC |
| mammoth | 1.13.0 | BSD-2-Clause |
| mathjs | 15.2.0 | Apache-2.0 |
| mermaid | 12.2.0 | MIT |
| node-pty | 1.1.0 | MIT |
| pdf-lib | 1.17.1 | MIT |
| pdfjs-dist | 6.4.299 | Apache-2.0 |
| pyodide | 314.0.7 | MPL-2.0 |
| qrcode | 1.5.4 | MIT |
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| react-markdown | 10.1.0 | MIT |
| react-syntax-highlighter | 16.1.2 | MIT |
| read-excel-file | 9.3.12 | MIT |
| recharts | 2.15.4 | MIT |
| rehype-katex | 7.0.1 | MIT |
| remark-gfm | 4.0.1 | MIT |
| remark-math | 6.0.0 | MIT |
| remark-parse | 11.0.0 | MIT |
| sonner | 2.0.8 | MIT |
| tailwind-merge | 3.7.0 | MIT |
| tailwindcss | 4.3.3 | MIT |
| tw-animate-css | 1.4.0 | MIT |
| unified | 11.0.5 | MIT |

## neonize dan whatsmeow (19.9, komponen opsional, tidak dibundel)
* `neonize` 0.5.2 (krypton-byte/neonize): Apache-2.0. Dipasang pemilik ke folder data lewat Settings > Remote > WhatsApp; tidak ada kodenya di repo ini.
* `whatsmeow` (tulir/whatsmeow): MPL-2.0, terkandung sebagai pustaka bersama (DLL) di dalam wheel neonize; tidak dimodifikasi dan tidak didistribusikan oleh Works.

## Teks aturan Ponytail (22.3-b, disalin)

Teks Coding rules di `services/agent/catalog/coding_rules.json` disalin dari Ponytail (`skills/ponytail/SKILL.md`, commit `96608e078b2d`, https://github.com/DietrichGebert/ponytail), tanpa bagian khusus Claude Code (hook dan perintah slash). Lisensi MIT:

```
MIT License

Copyright (c) 2026 DietrichGebert

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Teks gaya Caveman (22.3-c, disalin)

Teks level Terse di `services/agent/catalog/terse_style.json` disalin dari Caveman (`skills/caveman/SKILL.md`, commit `9b243662ff98`, https://github.com/JuliusBrussee/caveman), Copyright 2026 Julius Brussee, lisensi Apache-2.0 (teks lengkap: [docs/licenses/Apache-2.0-caveman.txt](docs/licenses/Apache-2.0-caveman.txt); pemberitahuan: [NOTICE](NOTICE)). Perubahan: dibuang bagian khusus host (frontmatter, bagian Persistence, aturan 7 "Tool runs", butir 6 di "When to break the rules", frasa `/caveman-compress` exempt) dan ditambah satu paragraf cakupan Works. Teks SKILL.md identik (89 baris, sha1 `1b862c65fff4dfb762c7de969c7cceb07a296486`) di commit `2e068f735253` dan `9b243662ff98`; salinan plugin 4.0.1 (`2e068f7`) diperiksa 2026-11-20.

Pembaruan katalog aturan prompt (Fase 31.3c) atas klik pemilik menyimpan salinan teks Ponytail (MIT) dan Caveman (Apache-2.0) di `<WORKS_DATA_DIR>/prompt-rules/` dengan lisensi dan hak cipta utuh seperti di atas; berkas override ditolak bila lisensi atau hak cipta berbeda dari katalog bawaan.

## Snapshot katalog model models.dev (25.4, disalin dan dipangkas)

Snapshot `services/agent/catalog/models_dev.json.gz` (diunduh dari `https://models.dev/api.json`, repo https://github.com/sst/models.dev, commit `c2b10ec21b6a`, 2026-11-25) dipangkas ke bidang harga dan kapabilitas yang dipakai Works lalu dikompres gzip. Lisensi MIT:

```
MIT License

Copyright (c) 2025 models.dev

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Paket font lokal (28.2, bundel offline)

Lima keluarga font tambahan dibundel lokal (tanpa CDN, hanya subset latin/simbol yang dipakai) pada 2026-12-09. JetBrains Mono (`@fontsource-variable/jetbrains-mono`), Inter (`@fontsource-variable/inter`), Source Serif 4 (`apps/ui/public/fonts/source-serif-4.woff2`), dan Works Diagram Mono (`apps/ui/public/fonts/works-diagram-mono.woff2`) tetap dipertahankan.

| Font / berkas | Versi | Sumber resmi | Lisensi | Tanggal |
|---|---|---|---|---|
| Geist (`@fontsource-variable/geist`, `files/geist-latin-wght-normal.woff2`) | 5.3.1 | npm `@fontsource-variable/geist` (`https://github.com/fontsource/font-files`, hulu `https://github.com/vercel/geist-font`) | SIL OFL-1.1 | 2026-12-09 |
| Geist Mono (`@fontsource-variable/geist-mono`, `files/geist-mono-latin-wght-normal.woff2`) | 5.3.1 | npm `@fontsource-variable/geist-mono` (`https://github.com/fontsource/font-files`, hulu `https://github.com/vercel/geist-font`) | SIL OFL-1.1 | 2026-12-09 |
| Fira Code (`@fontsource-variable/fira-code`, `files/fira-code-latin-wght-normal.woff2`) | 5.3.1 | npm `@fontsource-variable/fira-code` (`https://github.com/fontsource/font-files`, hulu `https://github.com/tonsky/FiraCode`) | SIL OFL-1.1 | 2026-12-09 |
| Noto Sans Symbols 2 (`@fontsource/noto-sans-symbols-2`, `files/noto-sans-symbols-2-symbols-400-normal.woff2`) | 5.3.1 | npm `@fontsource/noto-sans-symbols-2` (`https://github.com/fontsource/font-files`, hulu `https://github.com/notofonts/symbols`) | SIL OFL-1.1 | 2026-12-09 |
| Symbols Nerd Font Mono (`apps/ui/public/fonts/symbols-nerd-font-mono.woff2`, dikompres dari `SymbolsNerdFontMono-Regular.ttf`) | v3.5.1 | GitHub Release `ryanoasis/nerd-fonts` (`https://github.com/ryanoasis/nerd-fonts/releases/tag/v3.5.1`, arsip `NerdFontsSymbolsOnly.zip`, sha256 `fdca3682534f6f65e1ccb2345b0362ccf67d9b8eca7c8025330946e93e2473bc`; hasil woff2 sha256 `b9e4e6812ea40d1a4679ecc349a74d38792acc8382f235c30b69a820bfef4109`) | MIT (salinan lengkap di `apps/ui/public/fonts/LICENSE-NerdFonts.txt`) | 2026-12-09 |

Lisensi MIT untuk `Symbols Nerd Font Mono` (`ryanoasis/nerd-fonts` v3.5.1):

```
The MIT License (MIT)

Copyright (c) 2014 Ryan L McIntyre

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Set ikon di dalam Symbols Nerd Font Mono (v3.5.1)

`Symbols Nerd Font Mono` menggabungkan glyph dari set ikon berikut. Daftar dan lisensi disalin dari `README.md` arsip `NerdFontsSymbolsOnly.zip` v3.5.1 (sha256 arsip `fdca3682534f6f65e1ccb2345b0362ccf67d9b8eca7c8025330946e93e2473bc`, diverifikasi 2026-12-09). Arsip hanya berisi satu berkas lisensi (`LICENSE`, MIT milik `ryanoasis/nerd-fonts`, disalin di atas); lisensi tiap set mengikuti tabel README ini.

| Set ikon | Upstream | Versi | Lisensi |
|---|---|---|---|
| Codicons | https://github.com/microsoft/vscode-codicons | 0.0.45 | CC BY 4.0 |
| Devicons | https://github.com/devicons/devicon | 2.17.0 | MIT |
| extraglyphs | https://github.com/source-foundry/Hack | - | MIT |
| Font Awesome | https://github.com/FortAwesome/Font-Awesome | 6.5.1 | CC BY 4.0 |
| Font Awesome Extension | https://github.com/AndreLZGava/font-awesome-extension | 0.0.3 | MIT |
| Font Logos | https://github.com/lukas-w/font-logos | 1.3.0 | unlicensed (menurut README arsip) |
| MaterialDesign | https://github.com/Templarian/MaterialDesign-Font | Oct 6, 2022 | Apache 2.0 |
| Octicons | https://github.com/primer/octicons | 18.3.0 | MIT |
| Seti and original | https://github.com/jesseweed/seti-ui | 0.8.1 | MIT |
| Pomicons | https://github.com/gabrielelana/pomicons | 1.001 | OFL 1.1 RFN |
| Powerline Extra | https://github.com/ryanoasis/powerline-extra-symbols | 1.200 | MIT |
| Powerline Symbols | https://github.com/powerline/powerline | 1.000 (ca 2013) | MIT |
| Power Symbols IEC | https://github.com/jloughry/Unicode | Feb 2015 | MIT |
| Weather Icons | https://github.com/erikflowers/weather-icons | 2.0.10 (1.100) | OFL 1.1 |

Atribusi CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/): glyph Codicons © Microsoft Corporation dan glyph Font Awesome © Fonticons, Inc. (Font Awesome Free 6.5.1) dipakai dalam font ini; glyph digabung dan dikompres ke woff2 (diubah format) tanpa pengubahan desain oleh Works. Glyph Material Design Icons berlisensi Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Pomicons dan Weather Icons berlisensi SIL OFL 1.1 (https://openfontlicense.org); Pomicons memakai Reserved Font Name, sehingga nama font turunan tidak boleh memakai nama tersebut. Copyright tiap set dimiliki pemegangnya masing-masing sebagaimana tertera di repositori upstream di atas.

## Logo pihak ketiga (Fase 30.5b)

Berkas di `apps/ui/src/assets/logos/` dipakai referensial untuk pemakaian pribadi; merek tetap milik pemiliknya. Rincian per berkas: `apps/ui/src/assets/logos/PROVENANCE.md`. Sumber berlisensi: repo Orca `stablyai/orca` (MIT, Copyright (c) 2026 Lovecast Inc.), `lobehub/lobe-icons` (MIT, Copyright (c) 2023 LobeHub), `simple-icons/simple-icons` (CC0 1.0). Tinjau ulang sebelum rilis publik.

**Prasyarat rilis publik:** blok lisensi di bawah wajib ikut terdistribusi bersama logo (MIT mensyaratkan pemberitahuan hak cipta dan teks lisensi), dan semua logo wajib ditinjau ulang sesuai catatan "WAJIB TINJAU ULANG" di `apps/ui/src/assets/logos/PROVENANCE.md`. Untuk pemakaian pribadi sekarang belum wajib. Teks diambil dari `gh api repos/<repo>/license` pada 2026-12-09.

### MIT: Orca (stablyai/orca): ikon agen, browser, konektor, klasifikasi galat (`services/agent/cli_engine/claude.py`), dan cincin status "working" (`apps/ui/src/styles.css`, dari `AgentWorkingSpinner.tsx` dan `main.css`)

https://github.com/stablyai/orca

```text
MIT License

Copyright (c) 2026 Lovecast Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```

### MIT: lobe-icons (lobehub/lobe-icons): logo Tavily dan LM Studio

https://github.com/lobehub/lobe-icons

```text
MIT License

Copyright (c) 2023 LobeHub

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```

### CC0-1.0: simple-icons (simple-icons/simple-icons): logo Docker, Tailscale, Git, dan WSL Ubuntu

https://github.com/simple-icons/simple-icons

Logo `docker.svg`, `tailscale.svg`, `git.svg`, dan `wsl.svg` berasal dari `icons/docker.svg`, `icons/tailscale.svg`, `icons/git.svg`, dan `icons/ubuntu.svg` (CC0-1.0, tanpa kewajiban atribusi; dicantumkan demi pelacakan). Perubahan: hapus `<title>`/`role`, tambah `fill="currentColor"` (`docker.svg`, `tailscale.svg`) atau `fill="#F05032"` / `fill="#E95420"` (`git.svg`, `wsl.svg`). Merek tetap milik Docker, Inc., Tailscale Inc., Git (Software Freedom Conservancy), dan Canonical Ltd. (Ubuntu).

### MIT: vscode-icons (vscode-icons/vscode-icons): logo PowerShell (`powershell.svg`)

https://github.com/vscode-icons/vscode-icons

Logo `powershell.svg` berasal dari `icons/file_type_powershell.svg` (dengan `<stop>` di-inline dan awalan id `ps-`; lihat `apps/ui/src/assets/logos/PROVENANCE.md`). Merek PowerShell tetap milik Microsoft Corporation.

```text
MIT License

Copyright (c) 2016 Roberto Huertas

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### MIT: Ponytail (DietrichGebert/ponytail): logo Ponytail

https://github.com/DietrichGebert/ponytail

Logo `ponytail.svg` berasal dari `assets/logo-dark.svg` repo ini, dengan perubahan (sanitasi, koordinat dibulatkan, isi hitam menjadi `currentColor`, isi putih menjadi `none`; lihat `apps/ui/src/assets/logos/PROVENANCE.md`). Teks lisensi MIT lengkap dari berkas `LICENSE` upstream (diambil 2026-12-10 lewat `gh api repos/DietrichGebert/ponytail/license`, blob `715d483338cea4365f0d91a27799cf61226d6bcf`). Merek dan ilustrasi Ponytail tetap milik pemiliknya; lisensi MIT berlaku untuk repo, bukan lisensi merek.

```text
MIT License

Copyright (c) 2026 DietrichGebert

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Apache-2.0: Caveman (JuliusBrussee/caveman): maskot Caveman Rock

https://github.com/JuliusBrussee/caveman

Copyright 2026 Julius Brussee. Aset `docs/assets/dancing-rock.svg` dipakai sebagai logo Caveman (`apps/ui/src/assets/logos/caveman.svg`). Lisensi: Apache License 2.0, http://www.apache.org/licenses/LICENSE-2.0 . Pemenuhan Apache-2.0 §4:

- **§4(a) salinan lisensi:** teks lengkap, identik byte-demi-byte dengan berkas `LICENSE` upstream (diverifikasi 2026-12-10), ada di [docs/licenses/Apache-2.0-caveman.txt](docs/licenses/Apache-2.0-caveman.txt) dan ikut terdistribusi bersama repo.
- **§4(b) penanda perubahan:** berkas SVG diubah dari aslinya: deklarasi XML, elemen `<title>`, serta atribut `width` dan `height` dihapus (sanitasi untuk penjaga SVG; lihat `apps/ui/src/assets/logos/PROVENANCE.md`). Gambar tidak diubah selain itu.
- **§4(c) pemberitahuan:** hak cipta dipertahankan (di atas dan di [NOTICE](NOTICE)); aset tidak membawa header hak cipta sendiri.
- **§4(d) NOTICE upstream:** berkas `NOTICE` upstream (diperiksa 2026-12-10) memuat baris "Caveman, Copyright 2026 Julius Brussee" (disalin di [NOTICE](NOTICE)) serta atribusi komponen pihak ketiga di `engine/`, `browse/`, `packages/cli/`, dan `extension/fonts/` yang tidak disalin ke Works dan tidak terdistribusi di sini; atribusi itu karenanya tidak diteruskan.

Catatan: sebelum Caveman 3.0.0 bagian skill/aset upstream berlisensi MIT (`LICENSE-MIT` upstream, Copyright (c) 2026 Julius Brussee); sejak 3.0.0 seluruh repo Apache-2.0. Works memakai syarat Apache-2.0 saat ini. Merek dan ilustrasi Caveman Rock tetap milik pemiliknya; lisensi kode/repo tidak memberi hak merek.

### MIT: Ollama (ollama/ollama): logo Ollama (`docs/favicon.svg`)

https://github.com/ollama/ollama

```text
MIT License

Copyright (c) Ollama

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```

### CC0 1.0: simple-icons (simple-icons/simple-icons)

https://github.com/simple-icons/simple-icons. Logo GitHub, Telegram, WhatsApp, Linear. CC0 1.0 Universal (pelepasan ke domain publik) tidak mewajibkan atribusi atau teks lisensi; teks lengkap: https://creativecommons.org/publicdomain/zero/1.0/legalcode. Merek tetap milik pemiliknya masing-masing.
