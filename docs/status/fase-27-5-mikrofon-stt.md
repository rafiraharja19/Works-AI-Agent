# Fase 27.5: UI mikrofon `MediaRecorder` + `Settings > Chat > Voice & Input`

- Status: **selesai implementasi dan verifikasi Electron, membuka PR ke `main` (menunggu `ci-ok` hijau dan tinjauan pemilik)**
- Diperbarui: 2026-12-08 WIB (Works UI, `orca_session_id:7993e4aa-b30e-4808-9da0-ffb6a75fb86b`)
- Branch / worktree: `fase-27-5-mikrofon-stt` di `D:\Works-AI-Agent\fase-27-5-mikrofon-stt`
- Item papan: 66
- Keputusan visual (disetujui pemilik): **1A** (kartu `Voice & Input` di bawah kartu `Preview` di `Settings > Chat`) dan **2A** (pil status rekam `bg-destructive/15 text-destructive-text` dengan penghitung `Recording · 0:XX / 2:00` + tombol Mic berubah jadi Stop; pil transkripsi `bg-accent/15 text-foreground` dengan `Spinner` `Transcribing…`).

## Ringkasan perubahan

1. **`apps/ui/src/components/chat-composer.tsx`**
   - Mengganti `webkitSpeechRecognition` / `SpeechRecognition` dengan `MediaRecorder` (`audio/webm;codecs=opus` / `audio/webm` / `audio/ogg;codecs=opus` / `audio/ogg`) dan `navigator.mediaDevices.getUserMedia({ audio: true })`.
   - Mengirim audio `multipart/form-data` ke `POST /api/stt` (berikut `duration_seconds` dan `language` bila bukan `auto`), lalu memasukkan transkrip ke composer (atau langsung mengirim bila `autoSend` aktif).
   - Menegakkan batas backend di klien (`5 MB` ukuran audio, `120 detik` durasi maksimum dengan henti otomatis), memetakan galat izin mikrofon / tanpa kunci Gemini / batas terlampaui menjadi pesan galat jelas, dan tidak menyimpan audio di klien setelah dikirim (potongan langsung dikosongkan dan track mikrofon dimatikan).
   - Menyediakan utilitas `getVoiceSettings`, `setVoiceSettings`, dan `useVoiceSettings` di `localStorage` (`works.voiceSettings`) dengan sinkronisasi lintas jendela (`storage` event).
2. **`apps/ui/src/components/settings/chat-section.tsx`**
   - Menambah seksi `Voice & Input` di bawah `Preview` berisi pilihan `Language` (`Select`, bawaan `Auto-detect`) dan sakelar `Auto-send after transcription` (`PaneSwitch`, bawaan mati), serta `PaneNote` privasi: *"Audio is sent to Google Gemini for transcription and is not stored by Works."*
3. **Pengujian Vitest**
   - Baru: `apps/ui/src/components/chat-composer-voice.test.tsx` (7 uji: deteksi dukungan format, rekam → `POST /api/stt` → transkrip + matikan track + tidak simpan audio, `language` hint + `autoSend`, izin mikrofon ditolak, galat backend 503 tanpa kunci Gemini, batas 5 MB di klien, henti otomatis 120 detik).
   - Diperbarui: `apps/ui/src/components/settings/chat-section.test.tsx`, `apps/ui/src/components/chat-bubble.test.tsx`, `apps/ui/src/components/chat-composer-collapse.test.tsx`, `apps/ui/src/components/chat-composer-layout.test.tsx`.

## Verifikasi

- `rtk npm run typecheck -w @works/ui`: **lulus** (0 error).
- `rtk lint` (di `apps/ui`): **lulus** (0 error).
- `rtk vitest run --maxWorkers=2` (berkas diubah + `design-tokens.test.ts`): **26/26 suite, 173/173 uji lulus**.
- **Uji Electron nyata** (terisolasi di `WORKS_DATA_DIR`, `NO_PROXY=127.0.0.1,localhost`, tema `light` dan `dark`, lebar `720`/`1280`/`1920`, 0 overflow horizontal): **25/25 cek lulus**, termasuk aktivasi `MediaRecorder` nyata di Electron, respons galat `POST /api/stt` nyata saat tanpa kunci Gemini, dan pemasukan transkrip ke composer.
- **Tangkapan layar**: `docs/design/screenshots/fase-27-5-mikrofon-stt/{light,dark}-{chat-recording-1280,settings-voice-1280,settings-voice-720}.png`.

## Langkah berikutnya

- Membuka PR ke `main`, memantau `ci-ok` sampai hijau, lalu mengirim `worker_done` (berhenti di PR, menunggu izin merge pemilik).
