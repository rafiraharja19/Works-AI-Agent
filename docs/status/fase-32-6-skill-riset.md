# Fase 32.6: Skill riset mendalam (M-45)

Branch `fase-32-6-skill-riset`. Tanpa UI baru: skill muncul di daftar skill setelah plugin dipasang pemilik, jadi tidak ada screenshot.

## Audit mini

| Pertanyaan | Hasil |
|---|---|
| Jalur skill bawaan | Tidak ada folder skill bawaan di luar plugin. Satu-satunya isi repo yang dibawa adalah plugin: `plugins/<nama>/` dengan `.claude-plugin/plugin.json` dan `skills/<skill>/SKILL.md` (contoh `plugins/playwright`, doc `services/agent/docs/plugins.md` bagian "Plugin bawaan repo"). Dipasang pemilik dari Settings > Plugins > folder, lewat antrean `plugin_store.stage` dan Approve. `catalog/curated.json` hanya daftar pin ke repo luar (commit + `tree_hash`), bukan tempat skill tulisan sendiri. |
| Format `SKILL.md` | agentskills.io, divalidasi `skill_format.validate_skill_dir`: frontmatter `name` (huruf kecil/angka/tanda hubung, sama dengan nama folder) dan `description` ≤ 1024 karakter. |
| Gerbang `catalog_verify` | Untuk plugin: `verify_plugin_info(info, root)` = G9 (tanpa hook, MCP lolos G8) + atas tiap skill `verify_skill_copy`: G5 (tanpa teks pengarah instruksi), G6 (tanpa rahasia), G7 (tanpa symlink). G4 (risiko skrip) tidak berlaku: tanpa `scripts/`. |
| Nama tool | `web_search` (`tools_web_search.py`), `web_extract` (`tools_local.py`), `delegate` (`subagents.py`, hanya bila ditawarkan ke sesi). |

## Keputusan

- Plugin baru `plugins/deep-research` (skill `deep-research`), tulisan sendiri, lisensi Apache-2.0 seperti `playwright`; tidak ada salinan pihak ketiga, tidak ada dependensi baru, tidak ada server MCP, hook, atau skrip.
- Batas: 6 `web_search` + 8 `web_extract`, maks 3 putaran, berhenti dan melapor bila habis.
- Format jawaban: Answer, Findings (tiap butir berakhir `([nama situs](URL))`), Disagreements, "Not answered yet" (selalu ada), "Searches used".
- Allowlist `remote_access` tidak berubah. Tidak ada skema, rute, atau logo baru (tidak ada produk pihak ketiga di UI).

## Uji

- `services/agent/test_deep_research_plugin.py`: paket valid, satu skill, tanpa hook/MCP, `verify_plugin_info` lulus, validator skill lulus, skill memuat batas, tool, format sumber, dan bagian belum terjawab.
- Kasus pemilik C20-01 di `docs/uji-kapabilitas.md` (model sungguhan, belum dijalankan).
