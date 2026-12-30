# Status: konteks agen terstruktur (31e.0–31e.16, termasuk 31e.1b dan 31e.9a–31e.9c)

- **Tahap:** merge: 31e.0 (#1178), 31e.1 (#1180), 31e.1b (#1177), 31e.2 (#1179), 31e.3 (#1181), 31e.4 (#1183), 31e.5 (#1187, #1191), 31e.6 (#1198), 31e.7a, 31e.7b (#1210), 31e.7c soal (#1223), 31e.8a (#1219), 31e.8b (#1227), 31e.8c1 (#1229), 31e.8c2 (#1231), 31e.9a (#1176), 31e.9b (#1189, #1194, #1200, #1205, #1215, #1225), 31e.9c (#1186), 31e.11a (#1211), 31e.11b1 (#1208), 31e.11b2 (#1214), 31e.11b3 (#1226), 31e.11b4 (#1221), 31e.11c1 (#1217), 31e.11c2 (#1224), 31e.12 (#1185), 31e.13 (#1182), 31e.14a (#1218). Berjalan: 31e.7c dengan model (menunggu kuota Gemini), 31e.16a. Sisa: 14b, 15, 16b.
- **Rencana:** [rencana-agent-context.md](../design/rencana-agent-context.md)
- **ADR:** [adr-31e-konteks-agen.md](../design/adr-31e-konteks-agen.md)
- **Kontrak:** [agent-context.md](../contracts/agent-context.md)
- **Uji singkat:** tool tiruan; model Claude, GPT, dan Gemini; angka di rencana §2.3. Temuan terbuka di §11. Uji ingatan di §2.4.
- **Langkah berikut:** 31e.7c dengan model (setelah kuota Gemini; biaya disetujui dulu), 31e.16a (worker lain), lalu 14b, 15, 16b. Daftar tool mesin CLI pindah ke 37.4b (keputusan pemilik 2026-12-30).
- **31e.16b (dicatat 2026-12-30):** (a) `agent_memory._asserted`: "aku dengar Budi tinggal di Surabaya" masih bisa mengganti otomatis; (b) `find` belum punya kemiripan makna, diselesaikan sebelum alias `find_skill` dihapus di 31e.15.
