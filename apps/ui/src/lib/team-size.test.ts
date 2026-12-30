import { describe, expect, it } from "vitest";
import { parseSidebarLayout } from "@/lib/sidebar-layout";
import { clampTeams, TEAMS_MIN, teamsMin } from "@/lib/sidebar-split";
import { TEAM_SIZE_DEFAULT, TEAM_SIZE_PRESETS, TEAM_SIZE_RANGE, teamSizePreset, teamSizeProps } from "@/lib/team-size";

const parse = (saved: object) => parseSidebarLayout(JSON.stringify({ version: 1, ...saved }));

describe("team and bot size storage (38.2t)", () => {
  it("stores only values that are not the default", () => {
    expect(parse({ size: { ...TEAM_SIZE_DEFAULT, botA: 35 } }).size).toEqual({ botA: 35 });
    expect(parse({ size: TEAM_SIZE_DEFAULT }).size).toBeUndefined();
  });

  it("drops broken, out of range, and fractional values", () => {
    expect(parse({ size: { teamH: 27, botH: 53, gap: -1, teamA: "40", botA: 20.5, sub: "left", line: true, extra: 1 } }).size).toBeUndefined();
    expect(parse({ size: [1, 2] }).size).toBeUndefined();
    expect(parse({ size: "large" }).size).toBeUndefined();
    for (const [key, [min, max]] of Object.entries(TEAM_SIZE_RANGE)) {
      for (const value of [min, max]) if (value !== TEAM_SIZE_DEFAULT[key as keyof typeof TEAM_SIZE_RANGE]) expect(parse({ size: { [key]: value } }).size).toEqual({ [key]: value });
    }
  });

  it("ignores sizes saved by another version", () => {
    expect(parseSidebarLayout(JSON.stringify({ version: 2, size: { botA: 35 } })).size).toBeUndefined();
  });

  it("turns the old hidden last message into a position, and keeps the rest of an old layout", () => {
    const old = parse({ teamPreview: false, teamSort: "name", row: 28 });
    expect(old.size).toEqual({ sub: "none" });
    expect(old).toMatchObject({ teamSort: "name", row: 28 });
    expect("teamPreview" in old).toBe(false);
    expect(parse({ teamPreview: false, size: { sub: "right" } }).size).toEqual({ sub: "right" });
  });

  it("names the starting point, or nothing for custom sizes", () => {
    expect(teamSizePreset(undefined)).toBe("Default");
    for (const preset of TEAM_SIZE_PRESETS) expect(teamSizePreset(parse({ size: preset.size }).size)).toBe(preset.name);
    expect(teamSizePreset({ botA: 17 })).toBeUndefined();
  });

  it("uses the sizes the owner tried for Large", () => {
    expect(TEAM_SIZE_PRESETS.find((preset) => preset.name === "Large")!.size).toMatchObject({ teamH: 45, botH: 40, gap: 2, teamA: 35, botA: 35, indent: 0, line: "no", tgap: 8, nameT: 15, nameB: 14, subS: 13 });
  });

  it("adds nothing to the list while the sizes are the default", () => {
    expect(teamSizeProps(undefined, undefined)).toEqual({});
  });

  it("sets indent only when it was changed, and keeps the Row height setting for bot rows", () => {
    const sized = teamSizeProps({ teamA: 40 }, 40) as Record<string, unknown> & { style: Record<string, string> };
    expect(sized["data-team-indent"]).toBeUndefined();
    expect(sized.style["--tl-bot-h"]).toBe("46px");
    expect((teamSizeProps({ botH: 30 }, 40) as { style: Record<string, string> }).style["--tl-bot-h"]).toBe("30px");
  });
});

describe("38.2t + 38.2y: batas bawah Teams mengikuti ukuran baris", () => {
  it("bawaan dan baris kecil tetap 128; baris besar menaikkan batas agar satu Team dan satu Bot muat", () => {
    expect(teamsMin(undefined, undefined)).toBe(TEAMS_MIN);
    expect(teamsMin({ teamH: 32, botH: 24 }, undefined)).toBe(TEAMS_MIN);
    expect(teamsMin({ teamH: 56, botH: 52 }, undefined)).toBe(152);
    expect(teamsMin({ botA: 40, botH: 24, teamH: 56 }, undefined)).toBe(145);
  });
  it("clampTeams memakai batas yang diberikan", () => {
    expect(clampTeams(0, 600, 152)).toBe(152);
    expect(clampTeams(0, 600)).toBe(TEAMS_MIN);
  });
});
