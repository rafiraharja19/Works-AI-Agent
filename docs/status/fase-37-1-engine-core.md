# Fase 37.1: kerangka mesin CLI netral vendor

Status: kode, tes kontrak, dan dokumen selesai; menunggu CI dan tinjauan. Jangan merge (pemilik yang merge).

- Kode: `services/agent/cli_engine/`, `routers/engines.py`, `GET /api/engines`. Semua mesin mati bawaan; registry aplikasi kosong.
- Tes: `test_cli_engine.py`; adapter berikutnya memakai `cli_engine/testing/contract.py`.
- Untuk 37.2: uji apakah SDK menggabung env induk (`cli_engine/transport/agent_sdk.py`), dan simpan id resume (kini hanya di memori).
- ADR: empat butir "Belum diselaraskan" sudah menjadi keputusan 12–15.
