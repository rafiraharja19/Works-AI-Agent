/** Ukuran baris Team dan Bot (38.2t, mockup `docs/design/mockup-pengaturan-ukuran-panel.html`). */

/** Batas penggeser; urutan kunci di sini juga urutan baku saat disimpan. */
export const TEAM_SIZE_RANGE = {
  teamH: [28, 56],
  botH: [24, 52],
  gap: [0, 8],
  teamA: [18, 44],
  botA: [16, 40],
  indent: [0, 32],
  tgap: [4, 14],
  nameT: [11, 16],
  nameB: [11, 16],
  subS: [10, 14],
} as const;

export const TEAM_SIZE_CHOICES = {
  line: [{ value: "no", label: "Hide" }, { value: "yes", label: "Show" }],
  sub: [{ value: "below", label: "Below the name" }, { value: "right", label: "Right of the name" }, { value: "none", label: "Hidden" }],
} as const;

export type TeamSizeNumber = keyof typeof TEAM_SIZE_RANGE;
export type TeamSize = Record<TeamSizeNumber, number> & { line: "no" | "yes"; sub: "below" | "right" | "none" };

/** Ukuran bawaan panel samping. `indent` 20: margin 20 + garis 1 + padding 6 = letak avatar Bot bawaan (16 + 1 + 10). */
export const TEAM_SIZE_DEFAULT: TeamSize = { teamH: 45, botH: 39, gap: 2, teamA: 32, botA: 24, indent: 20, tgap: 8, nameT: 13, nameB: 12, subS: 11, line: "yes", sub: "below" };

const SHORT = { tgap: 7, nameT: 13, nameB: 12, subS: 11, line: "yes" } as const;

export const TEAM_SIZE_PRESETS: { name: string; text: string; size: TeamSize }[] = [
  { name: "Default", text: "The usual sizes", size: TEAM_SIZE_DEFAULT },
  { name: "Large", text: "Large avatars and text", size: { teamH: 45, botH: 40, gap: 2, teamA: 35, botA: 35, indent: 0, tgap: 8, nameT: 15, nameB: 14, subS: 13, line: "no", sub: "below" } },
  { name: "Compact", text: "More bots on screen", size: { ...SHORT, teamH: 40, botH: 34, gap: 1, teamA: 28, botA: 24, indent: 12, sub: "below" } },
  { name: "One line", text: "Last message on the right", size: { ...SHORT, teamH: 36, botH: 28, gap: 1, teamA: 26, botA: 20, indent: 10, sub: "right" } },
  { name: "Names only", text: "Shortest list", size: { ...SHORT, teamH: 32, botH: 24, gap: 0, teamA: 22, botA: 18, indent: 8, tgap: 6, sub: "none" } },
];

/** Hanya nilai sah yang bukan bawaan; selain itu dibuang. Tanpa satu pun → `undefined`. */
export function parseTeamSize(raw: unknown): Partial<TeamSize> | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const saved = raw as Record<string, unknown>;
  const size: Record<string, unknown> = {};
  for (const [key, [min, max]] of Object.entries(TEAM_SIZE_RANGE)) {
    const value = saved[key];
    if (typeof value === "number" && Number.isInteger(value) && value >= min && value <= max && value !== TEAM_SIZE_DEFAULT[key as TeamSizeNumber]) size[key] = value;
  }
  for (const [key, choices] of Object.entries(TEAM_SIZE_CHOICES)) {
    const value = saved[key];
    if (value !== TEAM_SIZE_DEFAULT[key as "line" | "sub"] && choices.some((choice) => choice.value === value)) size[key] = value;
  }
  return Object.keys(size).length ? (size as Partial<TeamSize>) : undefined;
}

export function teamSizePreset(size: Partial<TeamSize> | undefined): string | undefined {
  const current = JSON.stringify(parseTeamSize(size));
  return TEAM_SIZE_PRESETS.find((preset) => JSON.stringify(parseTeamSize(preset.size)) === current)?.name;
}

/**
 * Atribut dan variabel CSS untuk pembungkus daftar Team (aturannya di `styles.css`). Ukuran bawaan → kosong, jadi panel
 * samping tidak disentuh; `always` untuk pratinjau, yang ada di Settings dengan skala teks sendiri.
 * `row` = "Row height" sidebar: tetap menentukan tinggi baris Bot selama "Bot height" tidak diubah.
 */
export function teamSizeProps(size: Partial<TeamSize> | undefined, row: number | undefined, always = false) {
  if (!size && !always) return {};
  const v: TeamSize = { ...TEAM_SIZE_DEFAULT, ...size };
  const px = (value: number) => `${value}px`;
  return {
    "data-team-sized": "",
    "data-team-sub": v.sub,
    "data-team-line": v.line,
    "data-team-indent": size?.indent === undefined ? undefined : "",
    style: {
      "--tl-team-h": px(v.teamH),
      "--tl-bot-h": px(size?.botH ?? (row ? row + 6 : v.botH)),
      "--tl-gap": px(v.gap),
      "--tl-team-a": px(v.teamA),
      "--tl-bot-a": px(v.botA),
      "--tl-indent": px(v.indent),
      "--tl-tgap": px(v.tgap),
      "--tl-name-t": px(v.nameT),
      "--tl-name-b": px(v.nameB),
      "--tl-sub": px(v.subS),
    } as Record<string, string>,
  };
}
