---
name: auto-git-ops
description: "Pemilik mengizinkan commit, push, PR, dan merge dilakukan otomatis tanpa minta persetujuan (diberikan 2026-10-21)"
metadata:
  node_type: memory
  type: feedback
  originSessionId: f9f1be27-08c7-4b2b-b1aa-9221422262a9
  modified: 2026-10-20T22:21:34.451Z
---

Pemilik berkata: "Lakukan pekerjaan PR, merge dan commit ini secara otomatis saja. Tidak usah minta persetujuan saya."

**Why:** persetujuan per langkah (push, PR, merge) memperlambat; aturan lama di PLAN.md/CLAUDE.md ("push/merge hanya dengan izin") digantikan untuk pekerjaan Works.

**How to apply:** commit, push cabang, dan merge ke main (merge commit, bukan squash) dikerjakan langsung setelah suite hijau, tanpa bertanya. Tetap: commit pakai `git -c user.name="RAFI RAHARJA"` (termasuk merge commit; sekali merge tanpa itu menjadi author "unknown" di e40e5c3), jangan force-push, jangan hapus cabang/worktree tanpa diminta, jangan sentuh repo TasKU. `create_pull_request` GitHub MCP selalu menampilkan formulir yang harus diklik pemilik, jadi merge dilakukan lokal lalu push main. Lihat [[model-split-plan-vs-implement]].
