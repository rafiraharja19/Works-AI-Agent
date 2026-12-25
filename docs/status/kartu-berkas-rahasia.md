# Status: kartu izin berkas rahasia untuk agen Works (PR 🔒)

**Keadaan (25 Desember 2026): sesi 3: kode, tes, dan dokumen selesai; sisa UI/PR.**
Acuan: `docs/security-model.md` §25 (tool Works) dan §21 (mesin CLI).

## Keputusan (berlaku)

- Awalan `secret*` tetap (termasuk `secretKey.json`, `secretsauce.txt`); hanya nama berawalan `secretar` dikecualikan. Kedua jalur.
- Tugas `/bg` yang dimulai pemilik **mendapat** kartu (dijawab lewat Inbox). Ditolak tanpa kartu: jadwal, webhook, email,
  subagen, envelope, perangkat hanya-lihat, orang lain lewat kanal, dan Hard Stop.
- Pemilik (25 Desember 2026): menimpa berkas rahasia yang sudah ada **selalu** berkartu. Berkas baru ikut izin tulis biasa.

## Yang sudah jadi

- Aturan nama, kartu, dan jalur yang berkartu: `docs/security-model.md` §25, termasuk batas yang diketahui.
- Sesi 3: `write_file` timpa, `browser_file_upload`, `browser_drop`, alamat `file:`; halaman `file:` rahasia tidak ditampilkan
  tanpa persetujuan. Kartu desktop menampilkan aksinya (judul "Secret file").
- Tes: `services/agent/test_secret_file_card.py`. Jalankan modul lewat `run_offline_tests.py -k <modul>`: `unittest` biasa
  membuat tes API gagal `403 host_not_allowed` karena env-nya berbeda.

## Sisa

1. PR ke `main`, kawal `ci-ok`. Jangan merge; menunggu persetujuan pemilik.

Screenshot kartu (terang dan gelap, Electron): `docs/design/screenshots/kartu-berkas-rahasia/`.
Catatan: di worktree ini `npm run build`/`typecheck` UI gagal karena `@silurus/ooxml` (dari `main`) belum ada di
`node_modules` junction; screenshot diambil dengan alias Vite sementara yang tidak di-commit. CI memasang dependensi penuh.
