# Fase 26b.9: audit keamanan Fase 26b (dokumen saja)
- Status: **selesai audit, siap PR dokumen ke `main` (menunggu CI dan keputusan pemilik atas S1–S2)**
- Diperbarui: 2026-12-08 WIB (Works Auditor, Gemini 4 Neon, item papan 61)
- Branch / worktree: `fase-26b-9-audit` di `D:\Works-AI-Agent\fase-26b-9-audit`
- Langkah terakhir selesai: audit penuh PR #868 (26b.1), #875 (26b.2), #876 (26b.3 + perbaikan 1 baris `mcp_manager.py`); penulisan `docs/design/audit-fase-26b.md`; pembaruan `docs/security-model.md`, `services/agent/docs/tools-and-permissions.md`, `docs/uji-kapabilitas.md`, dan `docs/PLAN.md`.
- Langkah berikutnya: pantau CI `ci-ok` hijau pada PR dokumen, lalu tunggu keputusan pemilik untuk merge dan apakah temuan sedang S1–S2 ditutup di irisan patch kecil sebelum/bersama UI 26b.
- Rencana disetujui: `docs/design/rencana-fase-26b.md` (§4 irisan 26b.9, §5); format acuan `docs/design/audit-fase-26.md`.
- Aturan khusus alur: hanya baca kode; tulis laporan dan dokumen saja (tidak ada perubahan kode produk); berhenti di PR.

## Ringkasan hasil audit
- **Verdict:** lulus dengan catatan (**0 tinggi**, **2 sedang**, **4 rendah/catatan**).
- **Skill `securitymaxxing:*`:** tidak tersedia di agen ini; dilakukan telaah manual setara (`diff`, `llm`, `secrets`, `authz`) dan dicatat di `docs/design/audit-fase-26b.md`.
- **Temuan sedang:**
  - **S1:** `tainted_by` tidak disimpan di `pending_tool_calls.state` dan hilang pada `ChannelLayer.start_resume` (`pending_tool_calls.py:179-181`, `channels.py:123-134`), termasuk perpindahan kanal Email → Desktop saat kartu izin dijawab dari Desktop.
  - **S2:** `latest_for_conversation()` pada `GET /api/inbox` tertimpa oleh pesan `clean` berikutnya di percakapan yang sama saat kartu izin masih terbuka, dan entri `clean` ikut menggeser ring buffer 50 entri global lintas kanal (`channel_screening.py:313-340`, `routers/inbox.py:95-97`).
- **Perbaikan `mcp_manager.py` di PR #876:** `if connection.error is None:` (`mcp_manager.py:333-335`) dinilai aman dan menjaga penegakan pin MCP (`tools_changed`) dari penimpaan `ExceptionGroup` saat teardown stdio di Windows.
- **Catatan path:** katalog uji kapabilitas di repo berada di `docs/uji-kapabilitas.md` (bukan `docs/design/uji-kapabilitas.md`), sehingga kasus Fase 26b ditambahkan ke `docs/uji-kapabilitas.md`.
