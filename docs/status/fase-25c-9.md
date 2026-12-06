# 25c.9 Audit fase 25c dan persiapan rilis 1.12.1

- Status: selesai (sebelumnya: audit fase 25c selesai, tangkapan layar tiga tema T1–T9 lengkap, dan berkas persiapan rilis 1.12.1 siap di PR; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 (worker Antigravity, Gemini 4 Neon High — Works Auditor + Works Ops)
- Branch / worktree: `fase-25c-9-audit-rilis` di `D:\Works-AI-Agent\fase-25c-9-audit-rilis`
- Langkah terakhir selesai:
  - Audit seluruh irisan 25c.1–25c.8 terhadap "Selesai bila" di `docs/design/rencana-fase-25c.md`, checklist `docs/design/works-design.md` §13 pada seluruh 23 berkas UI 25c, audit keamanan 25c.7 (chip berkas `run_shell`) dan 25c.6 (`/api/background/processes` + `.../stop`), serta inventaris temuan terbuka berperingkat di `docs/status/audit-fase-25c.md` (0 Critical, 0 High, 1 Medium, 5 Low, 4 Info).
  - Pengambilan tangkapan layar Electron nyata untuk seluruh tab T1–T9 pada tiga tema (`light`, `dark`, `tasku-light`) dibanding `docs/design/mockup-fase-25c.html` (35/35 cek lulus, 0 galat konsol, 0 horizontal scroll) di `docs/status/komparasi/bukti/fase-25c-9/`.
  - Persiapan rilis 1.12.1 sesuai `docs/PLAN.md` §7.2 langkah 1: naikkan versi `apps/desktop/package.json` dan `package-lock.json` ke `1.12.1`, tulis `docs/releases/1.12.1.md`, perbarui `services/agent/docs/security-model.md`, `docs/PLAN.md`, dan `docs/design/works-design.md` Lampiran A §11.
- Langkah berikutnya: verifikasi ulang `test_docs_sync` + `npm test -w @works/desktop` + `orca orchestration check --unread`, commit (`RAFI RAHARJA`), push cabang, buka PR, pantau `ci-ok`, lalu `worker_done` (tanpa merge, tanpa build paket/publish/tag/rilis).
- Menunggu: izin merge PR dari koordinator/pemilik; langkah rilis 2–5 (`dist`, R2 publish, konfirmasi auto-update pemilik, tag `v1.12.1`) dipegang koordinator dan pemilik.
