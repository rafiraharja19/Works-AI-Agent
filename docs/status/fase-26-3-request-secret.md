# Fase 26.3: tool request_secret

- Status: dikerjakan
- Diperbarui: 2026-12-03
- Branch / worktree: claude/fase-26-3-request-secret-167e10 (`.claude/worktrees/fase-26-3-request-secret-167e10`)
- Langkah terakhir selesai: implementasi, `test_tools_secret.py` (12 test lulus), tinjauan `securitymaxxing:diff` dan `securitymaxxing:secrets` (tanpa temuan rahasia)
- Langkah berikutnya: pastikan suite offline 0 gagal, buka PR ke `main` (jangan merge)
- Menunggu: tinjauan keamanan pemilik (poin di bawah)
- Rencana disetujui: baris 26.3 `docs/design/rencana-fase-25-34.md`
- Bahan: `docs/design/rencana-fase-26-3-request-secret.md`
- Aturan khusus alur: 🔒 wajib tinjauan keamanan pemilik sebelum merge; jangan sentuh `approval_policy.py` / `routers/approvals.py` (26.2)

## Poin tinjauan pemilik
1. `name` dipilih model. Injeksi prompt bisa meminta nama penting (mis. `anthropic_api_key`, `gmail_refresh_token`, `mcp_oauth_*`) dengan label `service` yang menyesatkan. Penahan saat ini: kartu menampilkan `secret:<name>` dan menimpa butuh konfirmasi. Memblokir namespace internal ada di luar baris rencana.
2. Daftar putih remote bertambah satu rute: `POST /api/secrets/requests/{id}`.
3. Arahan untuk kanal disampaikan model dari pesan galat `secret_needs_desktop`; gateway tidak mengirim teks pasti sendiri.
4. Penanda "tersimpan" ikut dibersihkan setelah 2 hari; kartu yang dijawab sesudahnya terbaca `cancelled` walau rahasia tersimpan.
5. `secret_store.py` tidak perlu diubah (cek keberadaan ada di `tools_secret.exists`).
