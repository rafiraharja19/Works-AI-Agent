# Status 35.9: temuan audit C1 sampai C4 🔒

2026-12-25: berhenti di batas bersih sesudah 2 kali compact. PR belum dibuka. JANGAN merge.

## Selesai

- C2, C3, C4: `c7df39701`.
- C1 butir 1 sampai 4 (keputusan pemilik di bawah), termasuk migrasi `0092_bot_job_mode.sql` dan dokumen.

## Verifikasi

- Modul backend terkait: 945 tes, 1 gagal (`test_bot_items` mengunci versi terakhir 91); sesudah diperbaiki, modul itu 20 tes OK. Suite penuh belum dijalankan (CI).
- UI tidak diubah.

## Keputusan pemilik C1 (25 Desember 2026)

1. Giliran `scheduler` milik Bot memakai yang paling sempit antara mode jadwal dan mode Bot.
2. Jadwal baru untuk Bot tanpa mode memakai mode Bot; Full access menjadi Auto. Tanpa Bot tetap Manual.
3. Jadwal Bot lama `manual` menjadi `auto` hanya bila mode efektif Bot `auto`. `plan` dan Bot Full access tidak diubah. Idempoten, dengan catatan audit.
4. Jadwal lewat `schedule_manage` tetap berkartu dan kartunya menyebut mode; agen tidak bisa menaikkan mode di atas mode Bot.
5. **Belum:** di formulir jadwal, satu kalimat singkat bila mode jadwal lebih longgar daripada mode Bot. Screenshot formulir terang dan gelap.

## Sisa pekerjaan

1. Butir 5. API sudah mengirim `bot_mode` pada daftar dan detail jadwal.
   - `apps/ui/src/lib/tasks-api.ts`: tambah `bot_mode?: JobMode | null` di `ScheduleJob`.
   - `apps/ui/src/components/tasks/jobs-tab.tsx` (`JobForm`, baris "How it works unattended"): bila `initial.bot_mode` ada dan `mode` lebih longgar (plan < manual < auto < full_access), deskripsinya menjadi `This Bot is set to {Plan|Manual|Auto|Full access}, so its mode applies.`
   - Tes dulu (harus gagal) di `jobs-tab.test.tsx`, kode di bawah.
   - `rtk vitest run --maxWorkers=2 src/components/tasks/jobs-tab.test.tsx`, typecheck, lint, screenshot ke `docs/design/screenshots/fase-35-9-temuan/`, lalu minta persetujuan pemilik.
2. Baca `docs/contracts/git-ci-release.md`, buka PR ke `main`, kawal `ci-ok`.

```tsx
describe("JobForm Bot mode hint", () => {
  const job = { id: "j1", name: "Bot digest", instruction: "Summarize", schedule_kind: "daily", schedule_spec: { time: "07:00" }, status: "paused", catch_up: "run_once", max_seconds: 600, max_steps: 4, notify: { channels: ["history"], on: [] }, next_run_at: null, last_run_at: null } as const;
  const HINT = /This Bot is set to .+, so its mode applies\./;

  it("says so when the schedule mode is looser than the Bot mode", () => {
    stubBackend(BACKEND);
    renderWithApp(<JobForm initial={{ ...job, notify: { channels: ["history"], on: [] }, mode: "auto", bot_mode: "manual" }} onDone={() => undefined} />);
    expect(screen.getByText("This Bot is set to Manual, so its mode applies.")).toBeTruthy();
  });

  it("stays quiet when the schedule mode is as strict as the Bot mode, or there is no Bot", () => {
    stubBackend(BACKEND);
    for (const [mode, bot_mode] of [["auto", "auto"], ["plan", "auto"], ["auto", null]] as const) {
      renderWithApp(<JobForm initial={{ ...job, notify: { channels: ["history"], on: [] }, mode, bot_mode }} onDone={() => undefined} />);
      expect(screen.queryByText(HINT)).toBeNull();
      cleanup();
    }
  });
});
```

## Catatan untuk isi PR

- Run jadwal Bot yang kartunya dijawab di kanal lain tetap dibatasi mode jadwal; tool kickoff Bot, papan item, dan profil subagent tidak tersedia di giliran itu.
- Migrasi menandatangani ulang persetujuan envelope yang masih sah.
- Formulir jadwal tidak punya pemilih Bot, jadi jadwal dari formulir tidak pernah milik Bot.
- Side chat untuk C4 tidak diuji tersendiri.
