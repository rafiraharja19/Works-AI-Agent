---
name: status-kerja-di-repo
description: "Status kerja aktif ada di docs/status/*.md per alur (papan: scripts/status-kerja.sh, hook SessionStart); memori status lama hanya sejarah keputusan"
metadata:
  node_type: memory
  type: project
  originSessionId: 60483b07-298e-4b5c-8b56-9db7f0243831
  modified: 2026-11-15T04:39:15.078Z
---

Sejak 2026-10-31 serah-terima sesi hidup di repo: satu berkas `docs/status/<slug>.md` per alur kerja, di branch alurnya. Papan gabungan dari semua branch: `bash scripts/status-kerja.sh` (dijalankan hook SessionStart di `~/.claude/settings.json`). Aturan lengkap: bagian "Kerja tahan putus" di `CLAUDE.md`.

**Why:** 2026-10-31 kuota akun habis di tengah audit backend dan audit GUI; laporan nyaris hilang di Temp/transkrip, dan sesi 14b tidak tahu ada audit GUI.
**How to apply:** mulai sesi dari papan kerja, bukan dari memori. Saat pemilik berganti akun Claude, main chat menulis `docs/status/serah-terima-<tanggal>.md` (terbaru: 2026-11-15, aturan kerja terbaru di §3-nya) + menyalin memori ke `docs/serah-terima/memori-claude/` dan skrip bantu ke `docs/serah-terima/skrip-main-chat/`; akun baru membaca serah-terima terbaru lebih dulu. Jangan simpan status kerja di memori. Memori fase lama (14b, 19, 21, injeksi) hanya untuk keputusan desain; bila bertentangan dengan git/`docs/status`, percayai git. Lihat [[simpan-sambil-jalan]] dan [[model-split-plan-vs-implement]].
