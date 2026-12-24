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

## 2. Selesai di sesi 1

| Butir | Isi |
|---|---|
| 1 | `origin` diteruskan lewat `MessageRow`, `ChatMessage`, `mapRow` |
| 2 | `apps/ui/src/lib/message-rail.ts` |
| 3 | `apps/ui/src/components/chat-message-rail.tsx` (belum dipasang); `flashMessage` dipisah dari `highlightMessage` |

Verifikasi 2026-12-24, semua di `apps/ui`:
- `npx vitest run` untuk `chat-message-rail`, `message-rail`, `text-sweep`, `design-tokens` (`--maxWorkers=2`): 4 berkas lulus. `design-tokens` sempat gagal satu kali karena `font-bold`; diganti `font-semibold` (mockup menulis 700).
- `npm run typecheck`: lulus. ESLint berkas baru: lulus. `npm run build`: lulus.
- Electron, screenshot, lint seluruh UI, suite penuh: **tidak dijalankan**.

Bukti render: tes "without re-rendering the list" menghitung render daftar di samping penanda saat gulir, arah kursor, dan roda.

## 3. Sesi 2: pemasangan (sesudah PR #1115 dan #1083 digabung)

Di `apps/ui/src/components/chat-pane-content.tsx`:

```tsx
import { ChatMessageRail } from "@/components/chat-message-rail";
```

Sisipkan sesudah `</FeatureBoundary>` milik `ChatExplainMarkers` (label `explain`) dan sebelum `<div ref={dockRef} data-chat-dock="">`, di fragmen `!isLanding && !openingConversation` yang sama dengan penggulir:

```tsx
<FeatureBoundary label="message rail">
  <ChatMessageRail key={conversationId ?? runtimeKey} messages={messages} scrollRef={scrollRef} />
</FeatureBoundary>
```

- `messages` = daftar pane yang sudah ada (steer tersaring); `scrollRef` = penggulir `data-page-scroll`. Keduanya sudah ada.
- `--insw` tidak perlu ditambah: sudah diset di pembungkus `data-chat-area`. Garis duduk `calc(var(--insw) + 14px)` dari kanan.
- `--dock-h` sudah diset pada `[data-chat-page]`; penanda berakhir di atas composer lewat variabel itu.
- Satu penanda per pane, jadi split pane ikut tanpa kerja tambahan. Tanpa toggle Settings.

Sisa sesi 2:
- Electron terang + gelap, `1280x800`, `720x800`, `720x600`; screenshot ke `docs/design/screenshots/penanda-pesan/`; persetujuan pemilik; PR.
- Periksa di aplikasi asli: tumpang tindih dengan daftar Chapters, kartu penjelas margin, dan Session rail yang mengambang; lompatan jauh pada percakapan tervirtualisasi (> ambang); lompatan saat jawaban masih mengalir; kontras garis di tema terang.
- Catat keputusan UI di `docs/design/works-design.md` Lampiran A §11.
