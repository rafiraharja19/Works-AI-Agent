# Revisi pemilik 3c (2026-11-16)

Hasil tinjauan pemilik atas [keputusan-3c.md](../status/keputusan-3c.md). Satu PR per jalur ke `fase-14b-3c-integrasi` (aturan [rencana-3c-jalur.md](rencana-3c-jalur.md) tetap berlaku: uji bertahap, Electron terang + gelap 1280, laporan `docs/status/uji-14b-l/revisi-3c-<jalur>/laporan.md`). Setelah semua merge dan CI PR 622 hijau, main chat me-merge PR 622 ke `main` (izin pemilik: "kerjakan revisi, merge dan kita lanjut lagi").

## Dikerjakan

| No | Jalur | Asal | Revisi |
|---|---|---|---|
| R1 | C | L5.5 | "Send to main chat" di jendela side chat terpisah juga meneruskan teks ke composer main chat (selain mengembalikan tab dan memfokuskan jendela utama). Composer tidak dikirim otomatis. **Selesai: PR 626.** |
| R2 | C | L7.2 | Durasi sorot pesan 2 dtk → 1,5 dtk (mockup), lewat token `--duration-highlight`. **Selesai: PR 623.** |
| R3 | A | L3.7b | Filter `ListToolbar`: "Event" di Tool hooks, "Last result" di Webhooks. **Selesai: PR 624.** |
| R4 | B | L4.4b | Hitungan di label tab Skills & tools sesuai mockup ("Installed · 14", "Waiting · 2"). **Selesai: PR 625.** |
| R5 | B | L4.5 | Tautan "Manage MCP servers" di kartu Tools ke Access › MCP servers. **Selesai: PR 625.** |
| R6 | B | L3.5 | Tool terkunci tampil abu-abu di ToolList Subagents dengan alasan dari backend (`tool_registry.locked_reasons`), tidak bisa dipilih. **Selesai: PR 625.** |

## Disetujui apa adanya
L3.9, L3.10, L3.12, L3.13a, L5.7 (keamanan), L6.2, serta keputusan lain di keputusan-3c.md yang tidak disebut di sini.

## Ditunda (pekerjaan lanjutan, butuh backend)
- L3.12 aturan Ask + pratinjau "last 50 commands".
- L4.7b tipe langkah Tool/Skill/Send to.
- L4.4b daftar sumber ala mockup.
- L5.7 jalur asli berkas di artifact (Open membuka berkas asli).
