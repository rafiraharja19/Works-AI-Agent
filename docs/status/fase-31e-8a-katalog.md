# 31e.8a 🔒: satu katalog, tersaring per Bot, subagen, mode, dan kanal

**Keadaan (2026-12-30): kode, tes, dan dokumen selesai; PR ke `main`. Jangan merge tanpa persetujuan.**

Cabang `fase-31e-8a-katalog`. Dispatch `task_20f21f60f355`. Sumber: `docs/design/rencana-agent-context.md` §4.6, §5.

## Selesai

- `agent_context/registry.py`: `build()` memberi entri (nama, ringkasan, asal, jenis, identitas izin, server, plugin) untuk tool bawaan
  sesuai kebutuhan, tool MCP, skill, dan panduan.
- Tidak ada aturan izin baru: katalog diturunkan dari daftar tool yang sudah ditawarkan. Hanya pintu MCP malas yang diurai lagi,
  lewat penyaring mode Plan dan Bot yang sama.
- Tidak ada panggilan ke server MCP, jadi server mati atau lambat tidak menghalangi katalog.
- Deskripsi pihak lain dibersihkan atau ditahan (`bot_memory.neutralize`): katalog, daftar skill di prompt, hasil `find_skill`,
  dan skill yang dipinjamkan ke subagen. Teks juga dipindai dalam bentuk rata, sehingga instruksi yang dipecah tiga baris tertangkap.
- Rekaman `classic` tidak berubah (tes rekaman lulus): hanya deskripsi berbahaya yang berubah.

## Batas yang diketahui

- Belum ada pemakai: `find` di 31e.8b, `use_tool` di 31e.8c. `tool_search` dan `find_skill` tetap berjalan.
- Deskripsi dan parameter tool MCP di deklarasi tool yang dikirim ke model masih tidak dibersihkan (perilaku lama).
- Server stdio yang mati diam-diam baru hilang dari katalog setelah satu panggilan gagal (perilaku `_recover` yang ada).

## Review keamanan (`securitymaxxing:diff`)

Dua temuan Medium, keduanya diperbaiki di PR ini: instruksi terpecah tiga baris lolos pemindai; `find_skill` mengirim deskripsi mentah.

## Verifikasi lokal

- Tes baru gagal dulu, lalu lulus (16 tes katalog).
- Modul prompt, skill, memori, plugin, subagen, MCP, dokumen, dan lingkaran impor: lulus. Suite penuh diserahkan ke CI.
