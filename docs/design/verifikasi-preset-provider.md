# Verifikasi preset provider (22.2-a)

Dibaca dari dokumentasi resmi provider pada **2026-11-19**. Hanya halaman dokumentasi yang dibaca; tidak ada kunci, akun, atau paket. Pemilik meninjau tabel ini sebelum merge 22.2-a.

| Preset | `base_url` | Sumber `base_url` | `key_page_url` | Sumber halaman kunci | Catatan |
|---|---|---|---|---|---|
| ollama | `http://localhost:11434/v1` | https://docs.ollama.com/api/openai-compatibility | — | — | Server lokal mengabaikan kunci |
| lmstudio | `http://localhost:1234/v1` | https://lmstudio.ai/docs/developer/openai-compat | — | — | Dokumen memakai 1234 tanpa menyebutnya "bawaan" |
| llamacpp | `http://localhost:9931/v1` | https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md | — | — | README menyebut `--port` bawaan 9931 (host 127.0.0.1); keputusan pemilik: 9931, mockup diperbarui |
| jan | `http://localhost:1337/v1` | https://docs.jan.ai/desktop/api-server | — | — | Host bawaan 127.0.0.1; kunci opsional |
| vllm | `http://localhost:8000/v1` | https://docs.vllm.ai (quickstart: "starts the server at http://localhost:8000") | — | — | |
| groq | `https://api.groq.com/openai/v1` | https://console.groq.com/docs/openai | `https://console.groq.com/keys` | https://console.groq.com/docs/openai dan /quickstart (tautan relatif `/keys` di host resmi) | `free_tier=true`: lihat tabel Free tier |
| openrouter | `https://openrouter.ai/api/v1` | https://openrouter.ai/docs/quickstart | `https://openrouter.ai/keys` | https://openrouter.ai/docs/api-reference/authentication | `free_tier=true`: lihat tabel Free tier |
| gemini | (kosong, bawaan SDK) | — | `https://aistudio.google.com/apikey` | https://aistudio.google.com/docs/api-key | `kind=gemini`; `free_tier=true`: lihat tabel Free tier |
| cerebras | `https://api.cerebras.ai/v1` | https://inference-docs.cerebras.ai/resources/openai | `https://cloud.cerebras.ai` | https://inference-docs.cerebras.ai/console/api-keys.md | `free_tier=false`: lihat tabel Free tier |
| anthropic | `https://api.anthropic.com` | https://platform.claude.com/docs/en/api/overview | `https://platform.claude.com/settings/keys` | halaman yang sama, "Getting API keys" | `kind=anthropic` (klien menambah `/v1/messages`) |
| openai | `https://api.openai.com/v1` | https://developers.openai.com/api/docs/quickstart (contoh memanggil `https://api.openai.com/v1/responses`) | `https://platform.openai.com/api-keys` | halaman yang sama | `/v1` diturunkan dari contoh, bukan dinyatakan |
| deepseek | `https://api.deepseek.com` | https://api-docs.deepseek.com/ | `https://platform.deepseek.com/api_keys` | halaman yang sama | |
| mistral | `https://api.mistral.ai/v1` | https://docs.mistral.ai/api (contoh `https://api.mistral.ai/v1/chat/completions`) | `https://console.mistral.ai` | https://docs.mistral.ai/getting-started/quickstart/ | Tautan konsol (Studio), bukan halaman kunci langsung |
| xai | `https://api.x.ai/v1` | https://docs.x.ai/docs/overview | `https://console.x.ai/team/default/api-keys` | https://docs.x.ai/developers/quickstart | |
| together | `https://api.together.ai/v1` | https://docs.together.ai/docs/openai-api-compatibility | `https://api.together.ai/settings/projects/~current/api-keys` | halaman yang sama | |
| fireworks | `https://api.fireworks.ai/inference/v1` | https://docs.fireworks.ai/tools-sdks/openai-compatibility | `https://app.fireworks.ai/settings/users/api-keys` | https://docs.fireworks.ai/getting-started/quickstart | |

`secret_name` cloud = `<id>_api_key`. Tidak dimasukkan (tidak diverifikasi hari ini): provider lain di luar daftar mockup.

## Free tier (dibaca 2026-11-19; kriteria pemilik: terbukti ada tier gratis tanpa bayar)

| Preset | `free_tier` | Bukti |
|---|---|---|
| groq | true | https://console.groq.com/docs/rate-limits memuat "Free Plan Limits" terpisah dari Developer Plan ("Upgrade to Developer plan..."). Kartu tidak disebut |
| openrouter | true | https://openrouter.ai/docs/api-reference/limits dan /docs/faq: model `:free`, tanpa kredit dibeli dibatasi 50 permintaan/hari. Kartu tidak disebut |
| gemini | true | https://aistudio.google.com/docs/pricing: tier "Free" ("Free input & output tokens") terpisah dari Paid. Kartu tidak disebut |
| cerebras | false | https://inference-docs.cerebras.ai/support/rate-limits: hanya Free Trial $5 kedaluwarsa 30 hari, wajib metode pembayaran terverifikasi; "no-cost tier that renews automatically" tidak ada |
| lainnya | false | Tidak ada klaim tier gratis yang dibaca; tidak ditandai |

Catatan: dokumen Groq, OpenRouter, dan Gemini tidak menyebut kartu secara eksplisit; "terbukti" di sini = tier gratis terdokumentasi terpisah dari tier berbayar.

---

## Pembaruan 25.1 (KL-6): Preset model gratis (dibaca 2026-11-25)

Dibaca dari dokumentasi resmi dan endpoint model publik masing-masing provider pada **2026-11-25**. Tidak ada kunci, akun, atau paket yang dibuat.

### Ringkasan keputusan untuk `catalog/provider_presets.json`

- **`openrouter` (model `:free`):** Sudah ada di `services/agent/catalog/provider_presets.json` sejak 22.2-a (`id: "openrouter"`, `kind: "openai_compat"`, `base_url: "https://openrouter.ai/api/v1"`, `secret_name: "openrouter_api_key"`, `key_page_url: "https://openrouter.ai/keys"`, `free_tier: true`). Seluruh field dan syarat tier gratisnya diverifikasi ulang pada 2026-11-25. Preset duplikat (mis. `openrouter_free`) tidak dibuat karena endpoint API, format kunci (`sk-or-v1-...`), dan kuota gratis per akun sama untuk model `:free` maupun berbayar, skema `provider_presets.py` tidak menyimpan daftar model, dan batas laju OpenRouter diterapkan global per akun.
- **Nous Portal:** **Tidak dimasukkan** ke `services/agent/catalog/provider_presets.json` sesuai aturan KL-6 (*"hanya bila `base_url`, halaman kunci, dan syarat tier gratis terverifikasi dari dokumentasi resmi pada hari irisan dimulai; yang tidak terverifikasi tidak dimasukkan"*):
  1. `base_url` (`https://inference-api.nousresearch.com/v1`) terverifikasi dari dokumentasi resmi dan endpoint `GET /v1/models` (HTTP 200, 410 model).
  2. Syarat `free_tier = true` tanpa bayar **tidak terpenuhi untuk API key statis** (jalur koneksi Works): beranda `portal.nousresearch.com` memang menampilkan paket **Free ($0)** untuk login Hermes Agent (*"Free models only · Standard rate limits · $0 monthly credits"*), namun tiga halaman perbandingan resmi Nous Portal (`/compare/openrouter`, `/compare/together-ai`, `/compare/fireworks-ai`, diperbarui 2026-11-11) menyatakan secara eksplisit: *"You create a Portal API key after adding credits or starting a plan, and API keys bill your credits pay-as-you-go per token, never a plan's included usage. Plans and top-ups are paid by card through Stripe."* Dokumen resmi Hermes (`portal-auth-for-third-party-apps.md`) juga menegaskan tidak ada server OAuth 2.0 publik untuk aplikasi pihak ketiga; aplikasi eksternal harus memakai API key statis dari `portal.nousresearch.com → API Keys`.
  3. Halaman kunci langsung (`https://portal.nousresearch.com/api-keys`) **tidak dapat diverifikasi langsung** karena tertahan HTTP 429 (`Vercel Security Checkpoint`) dan dilarang crawler di `robots.txt` (`Disallow: /api-keys`); halaman publik hanya menautkan `https://portal.nousresearch.com`.
  - Catatan opsi untuk pemilik: bila pemilik tetap ingin menyediakan preset Nous Portal sebagai preset berbayar (`free_tier: false`, `key_page_url: "https://portal.nousresearch.com"`, sejalan dengan `cerebras`/`mistral`), preset dapat ditambahkan pada tinjauan PR sebelum merge.

### Tabel sumber verifikasi (dibaca 2026-11-25)

| Provider | Field | Nilai | Sumber resmi (URL) | Tanggal dibaca | Status |
|---|---|---|---|---|---|
| OpenRouter | `base_url` | `https://openrouter.ai/api/v1` | https://openrouter.ai/docs/quickstart , https://openrouter.ai/docs/api-reference/authentication | 2026-11-25 | Terverifikasi (sudah ada di `provider_presets.json`) |
| OpenRouter | `key_page_url` | `https://openrouter.ai/keys` (kunci `sk-or-v1-` + 64 hex) | https://openrouter.ai/docs/api-reference/authentication | 2026-11-25 | Terverifikasi (sudah ada di `provider_presets.json`) |
| OpenRouter | `free_tier` & syarat | `true`: varian `:free` dan router `openrouter/free` berharga `$0`; 20 req/menit, 50 req/hari bila total kredit dibeli `< 10` (tanpa wajib bayar), naik menjadi 1.000 req/hari bila total kredit dibeli `>= 10`; pantau sisa lewat `GET /api/v1/key` (`free_model_daily_requests`); kartu kredit tidak disyaratkan; fallback ke model berbayar di array `models` tetap ditagih | https://openrouter.ai/docs/api-reference/limits , https://openrouter.ai/docs/faq , https://openrouter.ai/docs/guides/routing/model-variants/free , https://openrouter.ai/docs/guides/routing/routers/free-router | 2026-11-25 | Terverifikasi (`free_tier=true` dipertahankan) |
| Nous Portal | `base_url` | `https://inference-api.nousresearch.com/v1` (OpenAI-compatible; `GET /v1/models` HTTP 200, 410 model) | https://portal.nousresearch.com/compare/openrouter , https://hermes-agent.nousresearch.com/docs/integrations/nous-portal , https://hermes-agent.nousresearch.com/docs/getting-started/official-domains | 2026-11-25 | Terverifikasi |
| Nous Portal | `key_page_url` | Tidak terverifikasi langsung (`https://portal.nousresearch.com/api-keys` mengembalikan HTTP 429 Vercel Security Checkpoint dan masuk `Disallow: /api-keys` di `robots.txt`; dokumen publik hanya menautkan `https://portal.nousresearch.com` dan menyebut `portal.nousresearch.com → API Keys` di teks) | https://portal.nousresearch.com/ , https://portal.nousresearch.com/robots.txt , https://raw.githubusercontent.com/NousResearch/hermes-agent/main/skills/autonomous-ai-agents/hermes-agent/references/portal-auth-for-third-party-apps.md | 2026-11-25 | Tidak terverifikasi langsung (preset tidak dimasukkan) |
| Nous Portal | `free_tier` & syarat | Tidak memenuhi syarat API key gratis tanpa bayar: paket Free `$0` di beranda hanya untuk alur login Hermes Agent; halaman resmi menyebut pembuatan Portal API key dilakukan setelah menambah kredit atau memulai paket (kartu via Stripe) dan API key menagih kredit pay-as-you-go per token, bukan jatah paket | https://portal.nousresearch.com/ , https://portal.nousresearch.com/compare/openrouter , https://portal.nousresearch.com/compare/together-ai , https://portal.nousresearch.com/compare/fireworks-ai , https://raw.githubusercontent.com/NousResearch/hermes-agent/main/skills/autonomous-ai-agents/hermes-agent/references/portal-auth-for-third-party-apps.md | 2026-11-25 | Tidak memenuhi kriteria `free_tier=true` (preset tidak dimasukkan) |

### Model gratis yang dianjurkan untuk tool calling (dibaca 2026-11-25, hanya referensi PR/dokumen)

KL-6 menetapkan daftar ini tidak ditulis ke kode maupun `provider_presets.json`.

#### OpenRouter (`https://openrouter.ai/api/v1/models` + `https://openrouter.ai/docs/guides/features/tool-calling` + `https://openrouter.ai/docs/guides/routing/routers/free-router`)

Seluruh 12 model `$0` (`pricing.prompt = 0`, `pricing.completion = 0`) yang aktif pada 2026-11-25 mencantumkan `tools` di `supported_parameters`:

| Model ID | Nama tampilan | Konteks (token) | Dukungan tool calling menurut dokumentasi | Catatan |
|---|---|---|---|---|
| `openrouter/free` | Free Models Router | 200.000 | `tools`, `tool_choice` | Router otomatis ke model gratis aktif yang mendukung fitur permintaan (termasuk tool calling); paling tahan rotasi slug `:free` |
| `nvidia/nemotron-3-ultra-550b-a55b:free` | NVIDIA: Nemotron 3 Ultra (free) | 1.000.000 | `tools`, `tool_choice` | Dianjurkan untuk tugas penalaran/agentik konteks panjang |
| `google/gemma-4-31b-it:free` | Google: Gemma 4 31B (free) | 262.144 | `tools`, `tool_choice` | Mendukung masukan teks, gambar, video |
| `google/gemma-4-26b-a4b-it:free` | Google: Gemma 4 26B A4B (free) | 262.144 | `tools`, `tool_choice` | Varian MoE lebih ringan; masukan teks, gambar, video |
| `nvidia/nemotron-3.5-super-vl:free` | NVIDIA: Nemotron 3.5 Super VL (free) | 1.000.000 | `tools`, `tool_choice` | Mendukung masukan teks, gambar, video |
| `nvidia/nemotron-3.5-lightning:free` | NVIDIA: Nemotron 3.5 Lightning (free) | 1.000.000 | `tools`, `tool_choice` | Varian cepat konteks 1M |
| `inclusionai/ling-3.2-flash:free` | inclusionAI: Ling 3.2 Flash (free) | 1.048.576 | `tools`, `tool_choice` | Mendukung masukan teks, gambar |
| `baidu/ernie-5.5-flash-preview:free` | Baidu: ERNIE-5.5-Flash-Preview (free) | 1.024.000 | `tools`, `tool_choice` | Konteks 1M; teks saja |
| `particle-ai/particle-1:free` | Particle AI: Particle-1 (free) | 1.048.576 | `tools`, `tool_choice` | Mendukung masukan teks, gambar |
| `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` | NVIDIA: Nemotron 3 Nano Omni (free) | 256.000 | `tools`, `tool_choice` | Mendukung teks, audio, gambar, video |
| `liquid/lfm-3-1.7b:free` | LiquidAI: LFM3-1.7B (free) | 262.144 | `tools`, `tool_choice` | Model sangat kecil (1.7B) |
| `recursive/flint-v1.0:free` | Recursive: Flint (free) | 262.144 | `tools` (tanpa `tool_choice`) | Tidak mendukung `tool_choice` paksa |

#### Nous Portal (referensi saja — preset tidak dimasukkan; `https://inference-api.nousresearch.com/v1/models`, dibaca 2026-11-25)

Dari 410 model yang terdaftar di `GET /v1/models`, terdapat 4 model berharga `$0` yang seluruhnya mencantumkan `tools` dan `tool_choice` di `supported_parameters`:

| Model ID | Konteks (token) | Dukungan tool calling menurut dokumentasi | Catatan |
|---|---|---|---|
| `tencent/hy4-flash:free` | 1.048.576 | `tools`, `tool_choice` | Gratis di katalog API per 2026-11-25 |
| `meituan/longcat-2.5:free` | 1.048.576 | `tools`, `tool_choice` | Tampil sebagai `LongCat-2.5:Free` di beranda Portal |
| `upstage/solar-mini4:free` | 524.288 | `tools`, `tool_choice` | Gratis di katalog API per 2026-11-25 |
| `stepfun/step-3.7-flash:free` | 256.000 | `tools`, `tool_choice` | Gratis di katalog API per 2026-11-25 |

Catatan: dokumentasi resmi Nous Portal (`https://hermes-agent.nousresearch.com/docs/integrations/nous-portal`) mengingatkan bahwa seri Hermes 4 (`Hermes-4-70B`, `Hermes-4-405B`) **tidak dianjurkan** untuk loop tool calling agentik, dan promo `nvidia/nemotron-3-ultra:free` (4–18 Juni) sudah tidak berstatus gratis di Nous Portal pada 2026-11-25.
