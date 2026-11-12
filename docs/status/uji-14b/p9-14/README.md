# 9.14 Pane Notifications: gerbang 1.2

Electron nyata (`WORKS_DATA_DIR` sementara), lebar 1280 dan 1712, terang dan gelap, berdampingan dengan mockup (`npm run gerbang:mockup -- --section settings --state notif-...`). Berkas: `settings-<keadaan>-<tema>-<lebar>-{mockup,works}.png`.

Keadaan yang dilampirkan: `notif-jam-tenang`, `notif-jam-tenang-penuh`, `notif-mati`, `notif-tersimpan`. Keadaan `notif-awal`, `notif-jenis`, `notif-penuh`, `notif-mati-penuh` difoto dan diperiksa, tidak dilampirkan.

## Beda tersisa
- Badge "New" kedua di item Automations ada di mockup, bukan bagian 9.14.
- Mockup memakai kartu putih di atas modal putih; Works memakai `PaneCard` yang sama dengan Appearance (9.11): kartu `bg-card`.
- Badge "New" memakai `text-caption` (11 px); mockup 10 px, tidak ada token.
- Kotak pilih jam 88 px (mockup 76 px): di 76 px nilai "22:00" terpotong oleh padding `Select`.
- Toast "Saved" (`notif-tersimpan`) tampil di sudut jendela Works (sonner), bukan di dalam modal seperti mockup.
- Keputusan pemilik 2026-11-12: satu kunci `needs_approval`. Baris Chat berlabel "Needs your answer" (`needs_answer`) dan baris Scheduled work "Needs approval (chat and tasks)"; teks mockup "Needs your answer or approval" dan "Task needs approval" tidak dipakai.
