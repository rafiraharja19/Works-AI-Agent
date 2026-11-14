# Laporan 14b-L L1.1: identitas subagen (ikon + tint)

Branch `fase-14b-l1-1-identitas-subagen`. Backend saja; tanpa uji Electron.

## Yang berubah
- `apps/ui/src/lib/subagent-icons.json` (baru): 50 nama ikon (persis daftar pemilih di mockup L0.2, nama Tabler), 5 tint, bawaan `bot`/`neutral`. Sumber tunggal untuk backend dan UI.
- `services/agent/store/subagents.py`: `PROFILE_ICONS`/`PROFILE_TINTS` dibaca dari JSON itu. Nama ikon lama (`bot`, `pen-line`, `eye`, `list-checks`, `globe`, `sparkles`) tetap sah agar profil lama bisa diduplikasi/disimpan ulang. `ROLE_IDENTITY` memetakan 30 profil bawaan pemilik ke 30 ikon berbeda + tint; `ensure_defaults` menerapkannya hanya bila profil masih `bot`/`neutral` (pilihan pemilik tidak ditimpa). Profil buatan pemilik tetap `bot`/`neutral`.
- `apps/desktop/electron-builder.yml`: satu entri `extraResources` menyalin JSON ke `agent/subagent-icons.json`, karena `apps/ui` tidak ikut terpasang di app. Backend mencoba salinan itu dulu, lalu jalur repo. **Di luar batas brief (satu baris); main chat putuskan.**
- `services/agent/test_subagent_identity.py`: 3 tes (50 ikon unik, 5 tint; validasi; 30 profil dari `docs/design/profil-subagen-final.json` mendapat 30 ikon berbeda, pilihan pemilik tidak ditimpa, profil buatan tetap bot/neutral).

## Keputusan pemilik (2026-11-15, via main chat)
Tint memakai set DB yang ada, **tanpa migrasi**: `blue`, `green`, `amber`, `violet`, `neutral` (= accent, success, warning, pro, neutral di rencana). Merah tidak dipakai untuk tint (khusus galat). Akibat: **mockup L0.2 (pemilih ikon, permukaan 9) perlu merah → ungu** (main chat yang mengurus). Kolom `icon`/`tint` dan `CHECK` sudah ada sejak migrasi 0064; tidak ada migrasi baru.

## Catatan untuk sub-phase lain
- `subagents-card.tsx` masih memakai peta Lucide nama lama; L2.9/L3.1 menggantikannya dan memilih padanan Lucide untuk 50 nama Tabler.
- Pemetaan peran dijalankan tiap `ensure_defaults` (satu UPDATE per id, indeks PK); profil yang diimpor pemilik mendapat ikon pada panggilan berikutnya.

## Tes
`test_subagent_identity` 3/3 hijau. Suite offline penuh: 5091 tes, 0 gagal, 0 galat, 8 skip.

## Belum/Tidak dicek
Tampilan ikon di UI, Electron, aplikasi terpasang (jalur `agent/subagent-icons.json` belum diuji lewat `npm run dist`), DB nyata (tidak disentuh).
