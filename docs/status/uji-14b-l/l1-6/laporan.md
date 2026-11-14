# Laporan 14b-L L1.6: IPC jendela side chat

Branch `fase-14b-l1-6-ipc-side-chat`. Titik berhenti: **tinjauan keamanan IPC oleh pemilik** (bagian bawah).

## Yang dibangun
| Berkas | Isi |
|---|---|
| `apps/desktop/src/side-chat-window.mjs` (baru) | `validateTabId` dan `createSideChatWindows` (open / setOnTop / sendToMain), dependensi diinjeksi |
| `apps/desktop/src/main.mjs` | `createSideChatBrowserWindow`, 3 handler IPC, `closeAll` saat `before-quit` |
| `apps/desktop/src/preload.cjs` | 3 pemanggil + 2 pendengar di `works.desktop` |
| `apps/ui/src/routes/side-chat-window.tsx` (baru) | rute `#/side-chat-window?tab=<id>`: kerangka kosong (isi composer varian side = L5.5) |
| `apps/ui/src/routes/__root.tsx` | rute itu dirender tanpa sidebar; memasang `useSideChatWindowReturn` |
| `apps/ui/src/lib/side-chat/window-bridge.ts` (baru) | tab diaktifkan + panel dibuka saat jendela OS ditutup / dikembalikan |
| `apps/ui/src/lib/api.ts`, `routeTree.gen.ts` | tipe jembatan; pohon rute hasil generator |

## Kanal IPC
| Kanal | Arah | Argumen | Perilaku |
|---|---|---|---|
| `side-chat:open-window` | renderer → main (invoke) | id tab string `^[A-Za-z0-9_-]{1,64}$` | buka jendela OS; bila tab itu sudah punya jendela, fokuskan |
| `side-chat:set-on-top` | renderer → main | boolean | `setAlwaysOnTop` pada jendela **pengirim**; ditolak bila pengirim bukan jendela side chat |
| `side-chat:send-to-main` | renderer → main | tanpa argumen | jendela pengirim ditutup, jendela utama difokuskan dan menerima `side-chat:returned-to-main` |
| `side-chat:window-closed` | main → jendela utama (send) | id tab | jendela OS ditutup (X): tab kembali ke panel |
| `side-chat:returned-to-main` | main → jendela utama (send) | id tab | tab dikembalikan lewat tombol; tepat satu pemberitahuan (tidak ada `window-closed` ganda) |

Tab kembali ke panel: UI utama memanggil `activateSideChatTab(id)` + `setSideChatPanelOpen(true)`. Tab itu tidak pernah dihapus dari store jendela utama oleh L1.6, jadi "kembali" cukup mengaktifkannya (pemindahan tab keluar dari panel saat jendela terbuka adalah L5.5).

## Tinjauan keamanan IPC (untuk pemilik)
1. **Pengirim tepercaya.** Ketiga handler `invoke` memanggil `assertTrusted(event)` seperti IPC lain: `event.senderFrame.url` harus `app://works/` (atau Vite dev). Jendela side chat sendiri memuat URL itu, jadi lolos; frame/halaman lain ditolak.
2. **Permukaan argumen minimal.** Renderer tidak pernah mengirim URL, jalur, atau teks pesan. `open-window` hanya menerima id tab dan divalidasi regex di proses utama (bukan hanya di UI). URL yang dimuat dirakit proses utama: `${APP_ORIGIN}/index.html#/side-chat-window?tab=<encodeURIComponent(id)>`; tidak ada input bebas di dalamnya. `set-on-top` hanya menerima boolean tulen (`"ya"`, `1` ditolak).
3. **Target dari pengirim, bukan dari argumen.** `set-on-top` dan `send-to-main` bekerja pada `BrowserWindow.fromWebContents(event.sender)`; renderer tidak bisa menunjuk jendela lain. Jendela utama yang memanggilnya ditolak (`bukan jendela side chat`), jadi jendela utama tidak bisa dibuat always-on-top atau ditutup lewat jalur ini.
4. **Jendela side chat ketat setara jendela utama.** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`; `setWindowOpenHandler` menolak semuanya (hanya `https://` dibuka di browser luar); `will-navigate` diblokir ke luar origin tepercaya. Preload sama, jadi permukaan `window.works` sama dengan jendela utama (token backend ikut, karena jendela ini adalah UI aplikasi yang sama).
5. **Arah balik (main → renderer).** Pendengar di preload hanya meneruskan `String(tabId)` yang berasal dari id yang sebelumnya lolos `validateTabId`; tidak ada data renderer lain yang dipantulkan. UI mengabaikan id yang tidak ada di store (`activateTab` tidak mengubah state).
6. **Siklus hidup.** Satu jendela per tab (peta tabId → jendela); `before-quit` menghancurkan semuanya; callback `closed` memeriksa identitas jendela sebelum memberi tahu agar tidak ada pemberitahuan ganda atau salah tab. Jendela utama yang sudah hancur: tidak ada kiriman (diuji).
7. **Risiko sisa / keputusan untuk pemilik.**
   - Jumlah jendela side chat tidak dibatasi di proses utama (dibatasi secara praktis oleh batas tab di UI, `canAddTab`). Perlu batas keras di main? (Rekomendasi: tidak perlu, id tab hanya bisa berasal dari UI tepercaya.)
   - Jendela side chat memakai frame OS bawaan (tanpa strip tombol kustom): keputusan visual jendela ada di L5.5 / mockup L0.6.
   - Rute `side-chat-window?tab=` dapat dibuka manual di jendela utama via hash; hasilnya hanya kerangka kosong, tanpa efek samping.

## Pengujian
- `apps/desktop/test/units.test.mjs`: 5 tes baru (format id, satu jendela per tab, `window-closed`, penolakan pengirim bukan side chat dan non-boolean, `send-to-main` tanpa pemberitahuan ganda, jendela utama hancur). 75/75 lulus.
- `apps/ui/src/lib/side-chat/window-bridge.test.ts`: 2 tes (tab kembali ke panel, listener dilepas).
- `apps/desktop/test/e2e.mjs`: langkah baru "side chat IPC" (Electron nyata): id jahat ditolak dari jendela utama dan dari jendela side chat, set-on-top dari jendela utama ditolak, jendela OS terbuka di rute yang benar tanpa sidebar, set-on-top benar, send-to-main menutup jendela dan jendela utama menerima tepat satu `returned`. Daftar kunci `window.works.desktop` di langkah jembatan diperbarui (sebelumnya sudah usang).

## Hasil uji (2026-11-15, Windows, Electron nyata)
- `node --test test/units.test.mjs`: 75/75. `vitest` (rute, side-chat, desktop-commands): 46/46. `tsc --noEmit` dan eslint: bersih (satu peringatan lama di `chat.tsx`).
- `e2e.mjs`: langkah "side chat IPC" lulus; 14/16 lulus. Dua gagal lain tidak terkait berkas L1.6 dan terjadi pada lingkungan ini: "jendela Windows: bilah judul…" dan "Python…Pyodide" (inti Pyodide lokal tidak ada di `apps/ui/dist` build ini). Satu proses uji pertama juga sempat gagal di "watchdog backend" (flaky, tidak terulang). Tidak diperiksa terhadap `main` murni.
- Uji interaksi visual terang+gelap tidak dilakukan: rute baru hanya kerangka teks "Side chat" (tampilan nyata di L5.5).

## Keputusan pemilik
2026-11-15: pemilik menyetujui tinjauan keamanan IPC L1.6 apa adanya, tanpa batas keras jumlah jendela side chat di proses utama (disampaikan oleh main chat).
