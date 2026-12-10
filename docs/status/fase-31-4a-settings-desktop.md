# Fase 31.4a langkah 1: Mockup Settings > Desktop, kartu Dependencies (C4)

Branch `fase-31-4a-settings-desktop-mockup`. Hanya mockup; tanpa perubahan `apps/ui`, `services`, atau skema. Berkas: `docs/design/mockup-settings-desktop-deps.html` (`?state=<id>&theme=light|dark&w=720|1280|1920&shot=1`). Screenshot: `docs/design/screenshots/fase-31-4a-settings-desktop/` (74 PNG: 26 keadaan x 2 tema di 1280, ditambah 5 keadaan kunci x 2 tema di 720 dan 1920; nama `<keadaan>-<tema>-<lebar>.png`). Konsol bersih (Chrome headless, tanpa pesan).

Rujukan: foto pemilik `Pasted image 20261207165459.png` (kartu CLIs: logo + nama, versi lama -> baru, Update/Copy, "Run in a terminal: ...", Update all) dan butir C4 di `Daftar Prompt PLAN (Audited).md`. Perilaku nyata: `apps/ui/src/components/settings/desktop-section.tsx`.

Kontrak backend yang sudah merge: `GET /api/external-agents/versions`, `POST /api/external-agents/{agent}/update` dan `/update-all` (`{confirm:true}`), `GET /api/prompt-rules/versions`, `GET /api/prompt-rules/{rule}/preview`, `POST /api/prompt-rules/{rule}/update` (`{confirm:true, preview_hash}`), `POST /api/prompt-rules/{rule}/reset`.

## Yang digambar
- Letak: Desktop app (opsi lama, tidak berubah) -> slot tray 31.5 (garis putus, penanda saja) -> **Dependencies** (satu kartu, dua kelompok dipisah garis tipis, bukan dua kartu) -> Maintenance -> Quit. Baris "Updates" lama = pembaruan aplikasi Works sendiri, tetap terpisah.
- **External programs**: Claude Code (logo `anthropic.svg`), Codex (`openai.svg`), Ollama (`ollama.svg`), LM Studio (`lmstudio.svg`, baru). Tiap baris: logo, nama, versi terpasang -> terbaru (mono), badge status, tombol sesuai kemampuan: **Update** (hanya claude, `can_update`), **Copy command** + baris "Run in a terminal: `npm install -g @openai/codex@latest`" (codex), **Open download page** (ollama, lmstudio). Header kartu: **Check again** dan **Update all** (aktif hanya bila ada agen `can_update` dan `needs_update`).
- **Prompt rules**: Ponytail dan Caveman (ikon generik; belum ada logo resmi; tautan upstream memakai logo GitHub). Versi (sha 12) terpasang -> terbaru, badge `Built-in`/`Override active`, status, **Preview** -> panel pratinjau -> **Apply update** (hanya setelah pratinjau; memakai `preview_hash`), **Reset to built-in** (hanya saat override aktif).
- Panel pratinjau: jumlah baris berubah, ukuran lama -> baru (bytes), peringatan tegas bila > 20 baris (pemilik wajib membaca seluruh diff), diff penuh yang bisa digulir (gutter nomor lama/baru + tanda +/- selain warna `--status-success-*`/`--status-danger-*`), id pratinjau (12 hex pertama `preview_hash`).
- Dialog konfirmasi (judul pertanyaan, kata kerja, Cancel default, tombol 32 px, radius 16): Update Claude Code, Update all, Apply update, Reset to built-in (destructive).
- Keadaan (id URL): `latest`, `updates`, `checking` (skeleton), `failed` (check_failed jaringan), `notinst`, `copied`, `cfmupd`, `updating`, `updok`, `updfail`, `updbusy`, `cfmall`, `updall`, `rbundled`, `roverride`, `pvshort`, `pvlong`, `pvlongread`, `cfmapply`, `cfmreset`, `applying`, `applyok`, `e409` (preview_changed), `eformat` (format_berubah), `elicense` (license_changed), `eunsafe` (penjaga injeksi, alasan tampil), `ebusy`. `check_unavailable` (LM Studio) tampil di `latest`/`updates`. Galat `too_large`, `invalid_schema`, `download_failed` memakai bentuk panel yang sama (teks di bagian dokumentasi mockup).

## Celah backend (harus diputuskan sebelum 31.4a langkah 2)
`GET /api/prompt-rules/{rule}/preview` hanya mengembalikan `changes` = 20 baris pertama. Keputusan pemilik: diff penuh ditangani di UI ini, jadi untuk menggambar diff penuh yang bisa digulir backend perlu mengembalikan seluruh baris berubah (batas atas, mis. 500 baris / 64 KB, dipotong dengan penanda). Mockup menggambar diff penuh; menambah field/ubah kontrak = irisan backend kecil sebelum UI.

## Keputusan untuk pemilik
1. Letak kartu: **(Recommended)** satu kartu Dependencies tepat di bawah Desktop app (sebelum Maintenance), slot tray 31.5 di antaranya / di bawah Maintenance / halaman Settings sendiri.
2. Urutan agen: **(Recommended)** urutan backend (Claude Code, Codex, Ollama, LM Studio) / yang punya pembaruan di atas / abjad.
3. Cek versi otomatis saat membuka halaman: **(Recommended)** otomatis sekali saat Desktop dibuka (cache backend 1 jam, galat 5 menit; skeleton saat jalan) + tombol Check again / hanya manual lewat Check again.
4. Update all: **(Recommended)** tombol secondary 24 di header kartu, aktif hanya bila ada yang bisa diperbarui, dengan dialog konfirmasi / disembunyikan bila tidak ada yang bisa diperbarui.
5. Wording konfirmasi Update: **(Recommended)** "Update Claude Code?" + "Works runs `claude update` on this computer ... up to 5 minutes ... recorded in the audit log." / teks lebih singkat tanpa menyebut perintah.
6. Apply update untuk diff > 20 baris: **(Recommended)** tombol Apply update nonaktif sampai diff digulir sampai akhir (keadaan `pvlong` vs `pvlongread`) / aktif langsung dengan peringatan saja.
7. (Diputuskan pemilik 2026-12-10, aturan ui-design butir 6: logo wajib, ikon generik bukan pilihan.) Logo baru di `apps/ui/src/assets/logos/`: `lmstudio.svg` (lobe-icons, MIT; Orca tidak punya LM Studio), `ponytail.svg` (logo-dark.svg dari repo DietrichGebert/ponytail, MIT, hitam jadi `currentColor`; ilustrasi wajah/karikatur, 47 KB), `caveman.svg` (maskot Caveman Rock, `dancing-rock.svg` dari JuliusBrussee/caveman, Apache-2.0; repo tak punya logo SVG lain). Baris `PROVENANCE.md` + hash, `THIRD_PARTY_NOTICES.md`, `cakupan-logo-penyedia.md` (bagian e) diperbarui. Catatan langkah 2: daftarkan tiga id di `BrandLogo`/`ProviderLogo`. Pilihan terbuka: Ponytail **(Recommended)** pakai logo resmi repo apa adanya / ganti ikon lain bila pemilik tidak ingin wajah itu di UI.
8. Hasil Update all dan Update: **(Recommended)** hasil tampil inline di bawah baris (sukses/galat, galat dengan keluaran terpotong dan Retry) / toast.
9. Diff pratinjau: **(Recommended)** teks diff memakai gutter + tanda +/- (tidak hanya warna) di blok mono `--code-*`-netral / tampilan unified tanpa gutter.

## Berikutnya
Persetujuan pemilik atas screenshot, lalu 31.4a langkah 2 (implementasi UI; perlu keputusan celah backend di atas).
