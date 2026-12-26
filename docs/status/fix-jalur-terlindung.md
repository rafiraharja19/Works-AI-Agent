# fix-jalur-terlindung 🔒 (tindak lanjut 31e.13, disetujui pemilik 2026-12-26)

**Status:** PR dibuka ke `main`, menunggu persetujuan pemilik. Jangan merge tanpa persetujuan.

**Isi:** `permissions.is_protected` menolak bayangan impor dan alias folder kode; modul pemutus izin dan `agent_context/` ikut terlindung.
Kontrak perilaku dan batasnya: `services/agent/docs/security-model.md`. Tes: `services/agent/test_protected_paths.py`.

**Belum dikerjakan (di luar cakupan):**
- `permissions.forbidden_reason` tidak mengenali ejaan `\\?\` dan `\\localhost\C$` untuk folder sistem (sudah ada sebelum perubahan ini).
- `is_protected` sekitar 7 ms per panggilan (sebelumnya 3,6 ms), karena daftar literal masih di-resolve tiap panggilan.
