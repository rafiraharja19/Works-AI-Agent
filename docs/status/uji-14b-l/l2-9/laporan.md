# Laporan 14b-L L2.9: SubagentAvatar

Branch `fase-14b-l2-9-subagent-avatar`. Komponen saja, belum dipasang (pemakaian = L3.1, L5.3). Tanpa uji Electron.

## Berkas
- `apps/ui/src/components/ui/subagent-avatar.tsx` (baru): `SubagentAvatar({ name, icon?, tint?, running? })`.
- `apps/ui/src/components/ui/subagent-avatar.test.tsx` (baru): 9 tes.

## Perilaku
- 22 px, ikon 13 px. Label aksesibel = `name` (`role="img"` + `aria-label`); ikon `aria-hidden`.
- Ikon: 50 nama Tabler dari `lib/subagent-icons.json` dipetakan ke padanan Lucide (dijaga tes: tiap nama menghasilkan satu svg) + 6 nama lama (`bot`, `pen-line`, `eye`, `list-checks`, `globe`, `sparkles`). Kosong/tak dikenal = `Bot`.
- `running`: opasitas 1 → .35 di tengah siklus 1,4 dtk (`@keyframes pl` mockup), kelas `motion-safe:` sehingga mati saat reduced motion.

## Peta tint → token (sama dengan `subagents-card.tsx`, tanpa token baru)
| tint | kelas |
|---|---|
| blue | `bg-accent/10 text-accent` |
| green | `bg-status-success-bg text-status-success-text` |
| amber | `bg-status-warning-bg text-status-warning-text` |
| violet | `bg-status-pro-bg text-status-pro-text` |
| neutral (dan fallback) | `bg-surface text-muted-foreground` |

## Keputusan perlu perhatian pemilik
**Radius:** mockup `.av` = 6 px. Token radius tidak punya 6 (`xs` 2, `sm` 4, `md` 8) dan lint melarang `rounded-[`. Dipakai `rounded-md` (8 px, token terdekat, sama dengan `subagents-card.tsx` yang ada) sesuai brief "pilih token terdekat dan catat". Bila pemilik ingin tepat 6 px, perlu token baru di `styles.css` (di luar batas brief).

## Tes
- `vitest` subagent-avatar: 9/9 hijau. `eslint` pada dua berkas: 0 galat. `tsc --noEmit`: 0 galat.

## Belum/Tidak dicek
Tampilan visual (terang/gelap, Electron), `npm run lint` seluruh `src` (hanya dua berkas baru), suite vitest penuh, pemetaan ikon Tabler → Lucide secara visual (padanan dipilih dari nama).
