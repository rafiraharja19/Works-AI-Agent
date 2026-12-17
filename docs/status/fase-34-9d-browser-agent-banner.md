# Fase 34.9d — Banner kendali + ambil alih tab agen (BT-4, BT-5) — status

Branch: `fase-34-9d-browser-agent-banner` (base `main` @ `b4046cb4`). Status: **diimplementasi; PR dibuka, menunggu persetujuan pemilik via screenshot (jangan merge).**
Di luar cakupan: 34.9e, 34.10. Partisi, token, dan endpoint koneksi dari 34.9c tidak diubah.

## A. Yang dibangun

- **Mockup (disetujui pemilik apa adanya, terang dan gelap):** T13 tiga keadaan (dikendalikan, dijeda, catatan Grab) di `design/mockup-fase-25c.html`; screenshot `mockup-*.png`.
- **Desktop** (`apps/desktop`):
  - `browser-tab-agent.mjs`: sewa punya status `running`/`paused`/`idle`. Klik atau tombol tepercaya pemilik pada tab agen (`input-event`: mouseDown, keyDown, rawKeyDown, char, touchStart; bukan mouseMove/wheel) menjeda sewa. Input CDP milik agen dibungkus `asAgent` (penghitung + jeda 80 ms) sehingga tidak pernah menjeda. Saat dijeda, setiap panggilan API ditolak `dijeda pemilik`; `lease.release` tetap jalan. Status dipancarkan hanya saat berubah.
  - `browser-tab.mjs`: IPC `browser:agentStop` dan `browser:agentResume` (hanya jendela pemilik, hanya tab `agent`), kanal status `browser:agent-control` hanya ke pemilik tab. Status jeda hidup hanya di proses main.
- **UI** (`apps/ui`): `AgentBanner` (`agent-banner.tsx`) di bawah toolbar `browser-tab-pane.tsx`: dikendalikan = Stop; dijeda = Stop + Continue; hilang saat idle. Stop memanggil `agentStop` (lepas sewa) lalu `POST /api/browser/stop` (menghentikan giliran agen untuk tab itu). Catatan Grab (BT-5) pada tab agen: teks "Sent as web content (untrusted)".
- **BT-5:** tidak ada jalur baru. Hasil Grab di tab agen tetap lewat `grabAttachment` → `wrapWebText` / `untrusted_web_content` → `sendToSideChat` → taint backend `web:attachment`.
- **Backend** (`services/agent/browser_tab.py`): galat `dijeda pemilik` dipetakan ke hasil alat `{"error":"tab_paused_by_owner","message":...}` (jangan coba ulang, tunggu Continue), bukan crash. Matriks izin tidak berubah (diuji).

## B. Uji

- `apps/desktop/test/browser-tab-agent-control.test.mjs` (6): status ke pemilik saja; input pemilik menjeda, mouseMove/wheel tidak; Continue; input CDP agen tidak menjeda; Stop melepas sewa; IPC hanya pemilik + tab agen.
- `apps/ui/src/components/browser/agent-banner.test.tsx` (6): running, paused, Continue, Stop, idle, catatan BT-5.
- `services/agent/test_browser_tab.py`: +2 (galat jeda = hasil alat dan pulih setelah Continue; matriks izin tak berubah).
- Electron sungguhan: `apps/desktop/test/fase-34-9d-browser-agent-banner-interaksi.mjs` (11/11): banner running; klik/ketik agen lewat API tidak menjeda (membuktikan Chromium memancarkan `input-event` untuk input CDP dan jeda `asAgent` cukup); input dari klien CDP lain menjeda; API menolak saat dijeda; Continue; Stop melepas sewa. Screenshot terang/gelap `light|dark-{agent,paused}.png` di `docs/design/screenshots/fase-34-9d-browser-agent-banner/`.

## C. Belum diverifikasi / catatan

- Input "pemilik" pada uji Electron berasal dari klien CDP kedua (bukan klik OS fisik). Klik/ketik OS asli pada `WebContentsView` tidak dapat dipicu skrip di mesin ini; jalurnya sama (`input-event`), tetapi belum dicoba tangan.
- Keadaan catatan Grab tidak ditangkap di Electron (butuh side chat terbuka); dicakup Vitest + mockup.
- Koordinator tidak menjawab `ask` gerbang mockup; persetujuan pemilik datang kemudian dan dipakai.
