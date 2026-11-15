---
name: ci-self-hosted-runner
description: "CI Works: saklar repo variable CI_RUNNER (self = runner lokal, kosong = windows-latest); sejak 2026-11-06 kembali ke runner lokal karena kuota GitHub habis"
metadata:
  node_type: memory
  type: project
  originSessionId: 21073ad8-fb41-40e4-b915-95b4034fee95
  modified: 2026-11-15T04:39:43.667Z
---

`.github/workflows/ci.yml` memilih runner lewat repo variable `CI_RUNNER`: `self` → `["self-hosted","Windows","X64"]`, selain itu `windows-latest`.

2026-11-06: kuota menit GitHub-hosted habis, pemilik minta pindah ke lokal. `CI_RUNNER=self` di-set, dua runner dinyalakan lewat `run.cmd` (bukan service): `D:\actions-runner` (LENOVOLOQ15IRX9) dan `D:\actions-runner-2` (LENOVOLOQ15IRX9-2).

2026-11-06 (malam): runner ketiga `D:\actions-runner-3` (LENOVOLOQ15IRX9-3) ditambah atas permintaan pemilik "untuk eksperimen" (binari + `_work\_tool` disalin dari runner-2, didaftarkan lewat `bin\Runner.Listener.exe configure`). Ketiganya dijalankan langsung `bin\Runner.Listener.exe run` (run.cmd tidak menyalakan Listener dari sesi agen). Runner 1 jangan dijalankan sebagai Administrator: pernah macet tidak mengambil job.

2026-11-06 (sore): pemilik sempat minta satu runner saja (runner putus "lost communication" saat mesin dibebani sesi Electron paralel), lalu membatalkannya; kedua runner tetap jalan. Mematikan runner hanya atas perintah pemilik.

**Why:** repo privat, menit Windows dihitung 2x; runner lokal dulu sering macet (antrean 7 jam, 2026-10-28), makanya sempat pindah ke hosted (PR #240).

**How to apply:**
- Run `run.cmd` mati bila komputer restart/jendela ditutup → CI antre. Cek `gh api repos/rafiraharja19/Works-AI-Agent/actions/runners`, nyalakan lagi bila offline.
- Kembali ke hosted: `gh variable delete CI_RUNNER` (atau set nilai lain). Run yang sudah antre tidak pindah; jalankan ulang.
- Paths-ignore hanya `docs/**` dan `*.md` di akar.

2026-11-15 (CI-1, PR 568): runner kini 4 (`-4` ditambah). Path filter: PR UI saja tidak menjalankan backend dan sebaliknya; berkas lintas lapisan memicu keduanya. Job `ci-ok` satu-satunya sinyal (job `skipped` bukan gagal). Di runner Windows jangan pakai `shell: bash` (memanggil stub WSL). Runner GitHub-hosted tidak tersedia (tagihan gagal). Tes supervisor lokal bisa meninggalkan `python -m supervisor.process` yang membuat CI gagal `[Errno 10048]`; pemilik izinkan mematikan proses dari venv checkout (bukan `D:\actions-runner\...`).

Watcher `automerge.sh` me-merge PR tanpa cek ("no checks reported") seketika: jalankan hanya setelah `gh pr checks N` menampilkan `changes`. Tes goyah saat mesin dibebani sesi + Electron: `eslint-rules.test.ts` (timeout 30 dtk), `test_pdf_isolation` (504); rerun sekali dulu.
