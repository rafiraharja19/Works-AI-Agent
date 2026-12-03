# Fase 26.5: UI kartu rahasia

- Status: menunggu pemilik
- Diperbarui: 2026-12-03 (sesi 9cfb1794, Sonnet)
- Branch / worktree: fase-26-5-kartu-rahasia (`.claude/worktrees/loving-visvesvaraya-e5149d`)
- Langkah terakhir selesai: audit UI; belum ada perubahan kode
- Langkah berikutnya: setelah keputusan visual dijawab, bangun komponen, vitest, uji Electron terang/gelap 720/1280/1920, screenshot, PR
- Menunggu: main chat/pemilik menjawab keputusan visual K1-K4 di bawah
- Rencana disetujui: baris 26.5 `docs/design/rencana-fase-25-34.md`
- Bahan: mockup `docs/design/mockup-fase-25-34.html` tab A2; API di `services/agent/tools_secret.py` dan `services/agent/routers/secrets.py`
- Aturan khusus alur: nilai rahasia tidak boleh tersimpan di state chat, store, localStorage, atau log sesudah Save/Cancel; input dikosongkan sesudah dikirim; vitest membuktikan keduanya; jangan merge

## Audit
- Komponen baru di luar `components/question-card/` (milik 26.4). Sambungan: `routes/chat.tsx` (tempat `QuestionCard`), `components/inbox-page.tsx` (`Row`).
- Composer tidak boleh menjadi sasaran jawaban kartu rahasia (`answerTarget` di `chat.tsx`), agar kunci yang diketik di composer tidak masuk state chat.
- Inbox sekarang akan menampilkan tombol polos Save/Cancel (`useQuestionChoices`) yang menjawab tanpa nilai; harus diganti kartu rahasia.
- Baris aktivitas `request_secret` tidak punya `target` (`tool_activity.target_for` mengembalikan `None`). Perlu satu tambahan backend: `target = secret:<nama>`.
- `ApprovalRow` sekarang akan menulis "Allowed once"/"Denied" untuk `request_secret`; perlu teks sendiri.

## Keputusan visual yang ditanyakan (mockup diam atau bertentangan)
- K1 teks transkrip: rencana "Saved as secret:nama", mockup "✓ API key saved as secret:tavily_key"; batal di mockup "Key not added.".
- K2 judul: mockup "Works needs an API key" dan tautan "Get a key at tavily.com"; API tidak mengirim URL dan rahasia tidak selalu API key.
- K3 keadaan timpa (nama sudah ada) tidak digambar di mockup.
- K4 keadaan "diminta dari kanal": mockup hanya menggambar balon di ponsel (teks dari model).
