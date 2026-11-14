---
name: tanya-tiap-keputusan-visual
description: "Pemilik 2026-11-13/14 — tanya SETIAP keputusan visual atau pilihan (pilihan ganda, rekomendasi pertama); merge hanya dengan izin eksplisit per PR"
metadata:
  node_type: memory
  type: feedback
  originSessionId: f3f9c984-e855-4e30-b0e6-7dc196da03a9
  modified: 2026-11-14T10:09:51.179Z
---

Pemilik: "TANYA KEPADA SAYA UNTUK SETIAP KEPUTUSAN VISUAL ATAU KEPUTUSAN MEMILIH PILIHAN". Setiap keputusan visual atau pilihan ditanyakan lewat AskUserQuestion pilihan ganda (maks. 4 pertanyaan per panggilan), dengan opsi rekomendasi di urutan pertama bertanda "(Rekomendasi)". Sesi worktree juga berhenti dan bertanya. Keputusan pemilik bisa mencabut mockup (contoh P1, P4, P11 di `docs/design/rencana-p11-2-perbaikan.md`).

Merge hanya dengan izin eksplisit per PR ("Ya, merge 497"), saat PR OPEN + CLEAN + semua check SUCCESS, `gh pr merge --merge`. PR dokumen saja tidak punya check CI; merge setelah OK pemilik.

**Why:** pemilik ingin memegang semua pilihan tampilan selama gerbang akhir 14b P11; mode otomatis juga menolak merge yang tidak diminta eksplisit.

**How to apply:** setelah audit, susun pertanyaan per butir sebagai pilihan ganda sebelum menulis brief; jangan memutuskan sendiri walau mockup tampak jelas bila masukan pemilik menyimpang darinya. Ini memperketat [[mockup-sumber-kebenaran]]. Lihat [[alur-main-chat-worktree]] dan [[masukan-nomor-foto]].
