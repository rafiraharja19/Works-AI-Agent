---
name: simpan-sambil-jalan
description: Hasil kerja langsung ditulis ke repo dan di-commit di branch alur; jangan hanya di scratchpad/Temp/transkrip karena kuota bisa habis kapan saja
metadata:
  type: feedback
---

Tulis laporan, temuan, keluaran subagen, rencana yang disetujui, dan foto rujukan pemilik langsung ke repo (branch alur, di-commit dan di-push). Perbarui `docs/status/<slug>.md` di setiap batas fase dan saat pemilik menyebut kuota hampir habis. Satu sesi = satu worktree; stage dengan path eksplisit, jangan `git add -A`.

**Why:** 2026-10-31 kuota habis di tengah dua audit; laporan GUI hanya ada di Temp dan laporan sapuan backend hanya di transkrip. Pemilik minta kejadian ini tidak terulang walau ganti sesi atau akun.
**How to apply:** ikuti `CLAUDE.md` bagian "Kerja tahan putus". Terkait [[status-kerja-di-repo]].
