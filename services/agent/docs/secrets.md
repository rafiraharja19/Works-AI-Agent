# Rahasia / API key dari GUI (Fase 8c-0)

Semua API key dapat diganti dari pengaturan tanpa mengubah `.env` dan tanpa restart.

- **Penyimpanan:** nilai dienkripsi (Fernet) di tabel `secrets` (migrasi 0010). **Master key** hanya ada di Windows Credential Manager (target `Works/master-key`, terikat akun Windows); tidak pernah di database, berkas, atau backup.
- **Aturan nama:** nama rahasia = nama variabel lingkungan huruf kecil (`GEMINI_API_KEY` -> `gemini_api_key`). Dikenal: `gemini_api_key`, `groq_api_key`, `anthropic_api_key`, `tavily_api_key`, `brave_api_key` (cadangan web search bila Tavily gagal); nama lain yang valid (`[a-z][a-z0-9_]{0,63}`) boleh, mis. token server MCP lewat `env_refs: {"TOKEN": "secret:nama"}`.
- **Prioritas:** rahasia dari GUI **menang**; `.env` hanya cadangan bila GUI belum mengisi. Referensi provider: `env:NAMA` (GUI lalu env) atau `secret:nama` (hanya GUI).
- **Berlaku langsung:** kunci Tavily dan Brave dibaca tiap panggilan; klien Gemini (`gemini_client.LiveClient`) dibangun ulang saat kuncinya berubah (`secret_store.on_change`) dan sekali saat start.
- **Tidak bocor:** API hanya mengembalikan status (`source`, `stored`, `decryptable`, 4 karakter terakhir bila nilai >= 12 karakter); audit mencatat `secret_set`/`secret_delete` dengan nama saja; log tidak memuat nilai.
- **Backup:** `backup_database` mengosongkan tabel `secrets` di salinan lalu `VACUUM`; `.env` bukan bagian backup. Setelah restore, isi ulang kunci di GUI. Database yang disalin ke komputer lain tidak dapat didekripsi (master key beda): status `decryptable: false`, aplikasi jatuh ke `.env`.
- **Bila Credential Manager tidak tersedia:** isi/ganti kunci ditolak dengan pesan aman (400); pembacaan jatuh ke `.env`.
- **UI:** Pengaturan > Kunci API ada di Fase 8c (backend dan API sudah siap).
