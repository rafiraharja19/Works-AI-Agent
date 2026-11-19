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
