# Status 31e.4: folder aturan dan pemuat

Cabang `fase-31e-4-aturan`. **Selesai dikerjakan, menunggu PR/merge.** Acuan: baris 31e.4 di `docs/design/rencana-agent-context.md` §6.

- Rekaman: `services/agent/evaluation/prompt_recording_31e4.json.gz`, 1014 prompt dari kode lama (`59819b491`): 1007 awal + 7 kasus `cek/*`
  (ditambah dengan `--record-new`, yang menolak bila kasus lama berubah). **Jangan direkam ulang untuk menutupi perbedaan.**
- 65 berkas di `agent_context/rules/classic/`; muat median 6,2 ms. Semua muncul di rekaman.
- Pengemasan: blok penyaring `stage-app.mjs` dijalankan ke folder sementara; 65 berkas ikut dan `prompt_builder` bisa diimpor dari salinan itu.
  Penyaring `electron-builder.yml` hanya dibaca; build penuh tidak dijalankan.
- Jangkar `.replace()` dan label bagian tetap di Python sampai 31e.15.
- Rekaman peka terhadap perubahan teks prompt dari PR lain; 31e.6 mengganti rekaman saat teks sengaja diubah.
