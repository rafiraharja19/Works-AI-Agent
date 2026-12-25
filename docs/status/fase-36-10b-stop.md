# 36.10b: Stop dan "Not in use" (backend dan desktop, tanpa UI)

**Status: selesai, di PR. PR 🔒: menunggu persetujuan pemilik, jangan merge sendiri.**

Acuan: `docs/design/rencana-resource-manager.md` RM-3, RM-4, RM-8, §5, §6, §7 baris 36.10b, §8.3.

## Isi

- **Backend:** `resource_stop.py`, `POST /api/resources/stop` dan `/stop-unused`, flag baris `stoppable`/`confirm`/`unused`, `browser_control.stop()` mematikan pohon proses.
- **Desktop:** RPC `process.stop` (`tab`/`terminal`), `terminalPty.stopById`, `tabs.stopProcess`, tanda `busy` pada terminal (agent CLI, Run code) dan tab (agen, memuat, bersuara), PID <= 0 dibuang.

## Uji `forcefullyCrashRenderer()` di Electron nyata (44.9.2, Windows, tab buatan tes)

- `forcefullyCrashRenderer()` memblokir event loop proses main 10005-10006 ms (sekali 1119 ms). Seluruh jendela Works beku, dan batas RPC backend juga 10 detik. Karena itu tab dihentikan dengan `process.kill(pid renderer)`: kembali dalam 0-1 ms, event `render-process-gone` sama (alasan `killed`), UI "This page stopped working" tetap dipakai, reload memberi PID baru.
- Empat tab (dua origin sama, satu situs lain, satu ber-iframe) masing-masing punya renderer sendiri. Stop satu tab tidak mematikan tab lain maupun renderer jendela Works.
- Iframe lintas situs berbagi renderer dengan tab situs tersebut. Stop tab itu mematikan iframe di tab lain; tab induknya tetap hidup dan tidak ditandai crash, iframe baru terisi lagi setelah tab induk dimuat ulang.
- Renderer yang dipaksa berbagi (popup dengan opener) mati dua-duanya. Tab Works tidak membuat hubungan opener (`window.open` ditolak lalu dibuka sebagai tab baru).

## Catatan untuk 36.10c

- "Not in use" hanya proses latar dan sesi chat yang chat-nya sudah dihapus. Terminal tidak pernah ditandai: proses utama tidak bisa membedakan PTY yatim dari PTY "Run code" yang hidup (§8.3).
- Terminal yang sibuk dengan perintah bawaan shell (tanpa proses anak) terbaca menganggur (`shortcut:` di `resource_usage.py`).
- Mockup tidak punya tombol Stop di baris tab browser milik pengguna, sedangkan tugas menyebut tab boleh dihentikan. Backend mendukungnya; 36.10c perlu keputusan tampilan.
