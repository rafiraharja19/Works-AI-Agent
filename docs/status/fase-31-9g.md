# Fase 31.9g (+ sisa 31.9h): infrastruktur tes

Cabang `fase-31-9g-infra-tes`. Status: siap tinjau (PR terbuka, menunggu CI).

## Dikerjakan
- `run_offline_tests.py`: cek versi dependensi di awal (`importlib.metadata` vs `requirements*.txt`, pembanding sendiri tanpa paket `packaging` yang tidak ada di venv CI; hanya paket yang tercantum). Gagal cepat (exit 2) dengan "venv basi: jalankan pip install -r requirements.txt" dan baris "paket X terpasang A, butuh B". `requirements.lock` tidak dicek (pin ber-hash, turunan requirements.txt).
- Pagar jaringan: `NetworkGuard` kini mencatat pemanggil (`berkas:baris fungsi`) untuk (a) koneksi non-loopback (tetap diblokir dengan pesan menyebut pemanggil) dan (b) koneksi ke proksi mati `127.0.0.1:9` (upaya keluar yang tadinya lolos karena proksi loopback). Bawaan: dihitung dan dilaporkan di ringkasan, exit code tidak berubah. `--strict-network`: ada upaya apa pun, suite gagal. CI memakai bawaan (tidak merah).
- Tes: `test_run_offline_tests_guard.py` (pembanding versi dengan fixture; pagar mencatat pemanggil).
- `apps/desktop/test/30-7-chatcalc-interaksi.mjs`: `sleep(2500)` buta diganti penanda `window.__sebelumMuatUlang` yang menunggu dokumen baru (polling `waitFor`, batas 30 detik).
- `docs/security-model.md` §9: R6 (penjaga injeksi Aturan Prompt hanya regex Inggris; pertahanan = commit pinned + tinjauan diff manusia + gerbang gulir).

## Pemanggil upaya keluar saat ini (suite penuh lokal)
19 upaya, 0 non-loopback:
- 9x `osv_check.py:49 default_transport` (tes tool connect/MCP yang memanggil `osv_check.check` tanpa `transport` palsu; `ProxyError`).
- 4x `gemini.py:185 embed` (jalur embedding memori lewat `agent_memory`, `ConnectError`).
- 4x `google_oauth.py:271 disconnect`, 2x `google_oauth.py:636 drive_disconnect` (pencabutan token ke Google saat tes disconnect).
Tidak diperbaiki di irisan ini: menyuntik fetcher berarti mengubah banyak tes lintas modul atau jalur produksi; ditunda. Gunakan `--strict-network` untuk memantau, naikkan jadi bawaan setelah pemanggil di atas disuntik.

## Verifikasi
- `run_offline_tests.py` penuh lokal (venv bersama): modul=393, test=5817, failure=0, error=0, skip=12, exit 0.
- `ci-ok`: lihat PR.
