# fix-gemini-pool-client
- Status: selesai (ditutup batch hygiene 2026-12-06)

Branch `fix-gemini-pool-client`. Disetujui pemilik 2026-11-28 (item 50).

## Akar masalah
Chat gagal "Sorry, something went wrong" dengan `RuntimeError: Cannot send a request, as the client has been closed.`
`provider_router._gemini_client_for(ref)` membuat `genai.Client` baru tiap panggilan; `GeminiAdapter` hanya menyimpan
`client.models`, jadi `Client` dibuang dan `Client.__del__` (google-genai 2.28.0) memanggil `close()` -> httpx tertutup
sebelum stream berjalan. Kunci utama memakai klien global (`gemini_client`/`LiveClient`), jadi tidak terkena.
Hanya `_gemini_client_for` yang bermasalah (`genai.Client(` lain: `gemini_client.build_client` tersimpan di `LiveClient`; sisanya `scripts/manual/`).

## Bukti
`GeminiPoolClientTests` di `services/agent/test_key_pool.py` (transport httpx dipalsukan, tanpa jaringan).
Tanpa perbaikan: 5 tes gagal/galat (modul `key_pool`: 39 tes). Dengan perbaikan: 39 lulus.

## Perbaikan
- `provider_router._gemini_clients`: cache `ref -> (SHA-256 kunci, Client)` terkunci thread; nilai kunci tidak disimpan.
- Nilai kunci berubah -> klien baru, klien lama `close()` eksplisit.
- `prune_gemini_clients()` (dipanggil dari `set_extra_keys` dan `provider_admin.delete_provider`) menutup klien untuk ref yang tak lagi dipakai provider Gemini mana pun.
- Tanpa pin `google-genai`, tanpa ubah timeout/`LiveClient`.
- Batas: kunci diganti di `secret_store` tanpa lookup baru menunda penutupan klien lama sampai lookup/prune berikut; stream berjalan yang memakai klien lama ikut tertutup saat kunci diganti.
