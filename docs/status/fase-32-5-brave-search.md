# Fase 32.5: Web search cadangan Brave (M-30)

Cabang `fase-32-5-brave-search`.

## Selesai
- `web_search.py`: `_tavily_request` mengembalikan `None` saat gagal (kunci kosong, 429/kuota, kunci ditolak, batas waktu). `tavily_search` lalu memanggil `_brave_request` (GET `https://api.search.brave.com/res/v1/web/search`, header `X-Subscription-Token`). Hasil dinormalisasi lewat `_normalize_results`, bentuk sama dengan Tavily; cadangan menambah kunci `provider: "brave"`, `images` kosong. Keduanya gagal: `error` (`SEARCH_FAILED_MESSAGE`).
- `web_search_configured()` (Tavily atau Brave) menggantikan `tavily_configured()` pada penentu ketersediaan tool di `stream_response.py` dan `context_usage.py`.
- `secret_store.KNOWN_SECRETS` + `secret_patterns.WORKS_SECRET_ENV`: `brave_api_key` / `BRAVE_API_KEY`. `routers/secrets.py`: pemeriksaan kunci Brave.
- `tool_activity.py` (di luar daftar irisan; perlu untuk baris aktivitas): ringkasan "… (via Brave Search)" dan `provider` saat cadangan dipakai.
- UI: baris "Brave Search" (kelompok Web search, logo `brave.svg` dengan provenance dan THIRD_PARTY_NOTICES) sudah ada dari Fase 30.5b; tidak ada perubahan UI, jadi tanpa screenshot.
- Tes: `test_web_search_brave_fallback.py` (transport palsu, tanpa jaringan).

## Catatan
- Syarat layanan Brave dibaca 2026-12-11 (lihat PR).
- Allowlist remote tidak berubah.
