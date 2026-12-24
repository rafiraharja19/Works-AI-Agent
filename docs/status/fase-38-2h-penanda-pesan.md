# Status: 38.2h penanda pesan pengguna

Acuan: [rencana](../design/rencana-penanda-pesan.md) · [mockup](../design/mockup-penanda-pesan.html). Branch `fase-38-2h-penanda-pesan`. Sesi 1 dari 2.

## 1. Pesan yang dihitung

Pesan dihitung bila semua benar (`isTyped` di `apps/ui/src/lib/message-rail.ts`):

| Syarat | Yang tersingkir |
|---|---|
| `role === "user"` | jawaban, catatan sistem, sapaan bot, laporan latar belakang (semua baris `assistant`) |
| tanpa `sideCard` | kartu "From side chat" (percakapan side chat sendiri ada di tabel lain) |
| `stages` tanpa `"steer"` | baris steer; panel chat juga menyembunyikannya, jadi tidak punya jangkar |
| `origin` kosong atau `"owner"` | `channel_untrusted` (webhook, email, scheduler) dan `tool` |

`origin` sudah ada di tabel `messages` (migrasi 0061) dan dikirim `GET /messages` (`SELECT *`); UI kini meneruskannya lewat `mapRow`. Tanpa perubahan backend. Pesan yang baru dikirim dari desktop belum punya `origin` dan dihitung.

### Batas yang diketahui
- Pesan Telegram/WhatsApp tersimpan `origin = "owner"` dan **ikut dihitung**. Kanal per pesan tidak disimpan; membedakannya butuh perubahan backend.
- Fork percakapan menyalin pesan tanpa `origin`, sehingga salinannya menjadi `owner`.
