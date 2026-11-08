---
name: model-split-plan-vs-implement
description: User uses Opus only for planning/audit and switches to Sonnet for implementation; stop before implementing when on Opus
metadata:
  node_type: memory
  type: feedback
  originSessionId: f9f1be27-08c7-4b2b-b1aa-9221422262a9
  modified: 2026-10-20T10:32:09.080Z
---

Opus dipakai hanya untuk membuat plan dan audit; implementasi dikerjakan Sonnet (pengguna ganti model sendiri).

**Why:** Pengguna menghentikan Opus di tengah implementasi plan docs Works (2026-10-20) agar implementasi pakai Sonnet.
**How to apply:** Saat berjalan sebagai Opus dan plan disetujui, jangan langsung implementasi; serahkan plan (path file plan + langkah tersisa) dan berhenti. Plan harus cukup rinci untuk dieksekusi model lain.
