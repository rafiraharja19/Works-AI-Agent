# 25.2 Nyalakan server lokal sekali klik (KL-1, asal 22.2-b2)
- Status: PR #756 dibuka; CI ui-desktop gagal karena `not_startable` belum punya judul/saran, diperbaiki, menunggu `ci-ok` baru
- Diperbarui: 2026-11-25
- Branch / worktree: fase-25-2-server-lokal di D:\Works-AI-Agent\fase-25-2-server-lokal
- Langkah terakhir selesai: `local_runtime.py` + `POST /api/providers/local/start` + `GET /api/providers/local/status`; tombol di kartu galat chat dan sheet Add provider; backend penuh 5383 tes 0 gagal; Vitest per folder hijau; Electron nyata dengan Ollama asli (SEMUA LULUS, terang+gelap, 1280x800/720x800/720x600; bukti di `docs/status/komparasi/bukti/fase-25-2/`).
- Langkah berikutnya: tunggu `ci-ok` hijau, lalu lapor ke koordinator; jangan merge.
- Menunggu: tinjauan keamanan pemilik sebelum merge (rencana §6).
- Keputusan pemilik 2026-11-25 (item 8): deteksi Ollama = `%LOCALAPPDATA%\Programs\Ollama\ollama.exe`, lalu `InstallLocation` dari kunci Uninstall ber-AppId tetap `{44E83376-CE68-45EB-8FC1-393500EB558C}_is1` (HKCU lalu HKLM); LM Studio = `%USERPROFILE%\.lmstudio\bin\lms.exe`.
- Temuan di luar irisan: lihat PR ("Temuan lain"): pengguna yang hanya punya provider lokal tanpa kunci selalu menerima kode galat `provider_unconfigured` (`setup_status` menilai "siap" dari provider berkunci).
