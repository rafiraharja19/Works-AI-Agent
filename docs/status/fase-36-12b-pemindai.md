# Status 36.12b: pemindai penyimpanan

- Status: merge (PR #1252)

Branch `pemindai-penyimpanan`. Rencana: `docs/design/rencana-storage.md` §1-§5. Cakupan: backend saja (tanpa pembersih 36.12c, tanpa UI 36.12d).

## Yang dibuat
- `services/agent/storage_scan.py`: pemindai hanya membaca. `routers/storage.py`: `GET /api/storage`, `POST /api/storage/scan`, `POST /api/storage/scan/cancel`.
- `local_models.installed_models()` kini menyertakan `modified_at` bila Ollama memberinya.

## Catatan untuk 36.12c (pembersih)
- Tiap butir menyimpan `_paths` (model: `_model`) di memori; `storage_scan.public()` membuangnya sebelum keluar API. Id berganti tiap pemindaian.
- Periksa ulang status dan tautan sesaat sebelum menghapus. Ukuran folder tidak menghitung tautan; pembersih juga tidak boleh mengikutinya.

## Keputusan dan batas
- "Basis data hanya diukur": berkas `works.db` dan backup tidak dibuka. Tabel aplikasi (tugas, Roles, pemakaian, judul chat) tetap ditanya lewat koneksi aplikasi untuk menentukan status.
- Repo dengan `filter.*.clean/process` di config lokal tidak diperiksa (Keep), karena `git status` akan menjalankannya. Filter di config global milik pengguna tetap berlaku.
- Prioritas CPU tidak diturunkan (disetujui koordinator, menggantikan "prioritas rendah" di tugas): di komputer sibuk, `git rev-parse` below-normal 26-36 dtk (normal 0,9 dtk, batas 30 dtk) dan thread below-normal 8-21 dtk untuk jalan berkas yang normalnya 0,15 dtk, sambil memegang GIL. Yang membatasi beban: `ENTRIES_PER_SECOND` (20.000), jeda pendek tiap 200 entri, satu pemindaian pada satu waktu, dan git satu per satu. Git yang melewati 30 dtk membuat butir itu saja Keep ("could not check this yet"), pemindaian tetap selesai.
