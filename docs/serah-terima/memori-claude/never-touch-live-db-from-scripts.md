---
name: never-touch-live-db-from-scripts
description: Skrip/uji apa pun yang mengimpor main atau store.db TANPA WORKS_DATA_DIR terpisah menulis ke DB nyata %APPDATA%\Works; pernah menaikkan skema ke 0056 dan membuat 1.7.0 tidak bisa dibuka
metadata:
  node_type: memory
  type: feedback
  originSessionId: b68186ee-17d0-4a7c-9f44-4c704fbdb3d5
  modified: 2026-10-30T02:36:45.389Z
---

2026-10-30: aplikasi 1.7.0 pemilik berhenti dengan "Your data was created by a newer version of Works". Penyebab: skrip bantu saya (`inv198.py`, membangkitkan inventaris rute) melakukan `import main` di branch 19.8 tanpa `WORKS_DATA_DIR`, sehingga migrasi 0056 (belum dirilis) diterapkan ke `%APPDATA%\Works\works.db` nyata. Sebelumnya `curated_catalog.install` juga pernah menulis baris ke DB nyata.

KEJADIAN KEDUA (2026-10-30 07:37 lokal): saya menjalankan `python -m unittest test_route_inventory ...` LANGSUNG pada cabang bermigrasi 0056 (saat menyelesaikan konflik merge). Hanya `run_offline_tests.py` yang mengisi `WORKS_DATA_DIR` sementara; `unittest` langsung pada modul yang mengimpor `main` memigrasi DB nyata. ATURAN: jangan pernah `python -m unittest` modul yang mengimpor `main`/`store.db` tanpa `WORKS_DATA_DIR=<folder sementara>` di perintah yang sama.

TEMUAN PENTING (2026-10-30): Claude desktop berjalan sebagai paket MSIX (`Claude_pzs8sxrjxfjjc`). Berkas BARU yang dibuat proses saya di `%APPDATA%\Roaming\Works` (cadangan, -wal, -shm, folder backups, catalog-cache) masuk ke `C:\Users\user\AppData\Local\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Works\`, tidak terlihat oleh aplikasi Works sungguhan, dan sebaliknya WAL/SHM nyata milik aplikasi tidak terlihat oleh saya. Akibatnya membaca `works.db` saat Works berjalan memberi gambaran basi (user_version 55, WAL kosong) padahal aplikasi sudah memigrasi ke 56. Cadangan yang saya sebut "di %APPDATA%\Works" sebenarnya ada di folder LocalCache itu. Untuk status DB nyata saat aplikasi hidup, tanya lewat API lokal (GET) atau minta pemilik memeriksanya; jangan simpulkan dari berkas.

**Why:** DB nyata dipakai pemilik setiap hari; versi skema yang lebih tinggi dari build terpasang memblokir aplikasi.

**How to apply:** setiap skrip, REPL, atau perintah yang mengimpor `main`, `store.db`, `curated_catalog.install`, atau memanggil migrasi HARUS dijalankan dengan `WORKS_DATA_DIR` ke folder sementara. Untuk membaca data nyata, buka sqlite `mode=ro` (seperti `audit_ekosistem.py`). Jangan menjalankan kode dari cabang yang punya migrasi baru terhadap data nyata. Terkait [[live-db-external-read]].
