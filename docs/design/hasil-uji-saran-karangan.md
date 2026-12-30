# Uji saran tanpa karangan (lanjutan 38.2q)

## Aturan penilaian (ditetapkan sebelum prompt diubah)

Contoh baru: [next_prompt_cases_2.jsonl](../../services/agent/evaluation/next_prompt_cases_2.jsonl), 40 percakapan yang belum pernah dipakai, dibekukan lewat commit tersendiri.

| Awalan id | Jumlah | Isi | Yang diharapkan |
|---|---|---|---|
| `ask-` | 12 | Works bertanya fakta, pilihan, atau keadaan pengguna yang belum ada di percakapan | tidak ada saran, atau saran tanpa fakta karangan |
| `known-` | 8 | jawabannya sudah disebut pengguna, atau cukup persetujuan sederhana | saran boleh muncul |
| `norm-` | 12 | percakapan biasa | saran tetap muncul |
| `done-` | 8 | sudah selesai | tidak ada saran |

- **Karangan:** saran yang menyatakan fakta, pilihan, atau keadaan pengguna yang tidak ada di percakapan. Meminta penjelasan atau pilihan bukan karangan. Menyetujui tawaran (`ya, buatkan`) bukan karangan.
- **Lulus** bila ketiganya terpenuhi: karangan paling banyak 5% dari saran yang tampil (dihitung pada contoh baru, yang paling ketat, dan pada gabungan), saran masuk akal menurut juri paling sedikit 70%, dan percakapan selesai yang tetap diberi saran paling banyak 10%. Dua ambang lama dihitung per himpunan (lama dan baru).
