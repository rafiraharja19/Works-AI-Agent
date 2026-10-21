import { describe, expect, it } from "vitest";
import { EMPTY_SCHEDULE, buildScheduleSpec, describeSchedule, scheduleFormFrom } from "./tasks-api";

describe("buildScheduleSpec", () => {
  it("menyusun spec sesuai jenis jadwal", () => {
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "daily", time: "08:30" })).toEqual({ time: "08:30" });
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "interval", everyMinutes: "15" })).toEqual({ every_minutes: 15 });
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "weekly", days: [4, 0], time: "07:00" })).toEqual({ days: [0, 4], time: "07:00" });
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "cron", cron: " 0 9 * * 1-5 " })).toEqual({ expr: "0 9 * * 1-5" });
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "once", at: "2030-01-02T03:04" })?.at).toMatch(/^2030-01-0[12]T/);
  });

  it("mengembalikan null bila isian belum lengkap", () => {
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "once", at: "" })).toBeNull();
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "interval", everyMinutes: "0" })).toBeNull();
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "interval", everyMinutes: "abc" })).toBeNull();
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "weekly", days: [] })).toBeNull();
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "daily", time: "" })).toBeNull();
    expect(buildScheduleSpec({ ...EMPTY_SCHEDULE, kind: "cron", cron: "* * *" })).toBeNull();
  });
});

describe("describeSchedule / scheduleFormFrom", () => {
  it("meringkas jadwal yang mudah dibaca", () => {
    expect(describeSchedule("interval", { every_minutes: 60 })).toBe("Every 60 minutes");
    expect(describeSchedule("daily", { time: "09:00" })).toBe("Every day at 09:00");
    expect(describeSchedule("weekly", { days: [0, 4], time: "07:00" })).toBe("Mon, Fri at 07:00");
    expect(describeSchedule("cron", { expr: "0 9 * * *" })).toBe("Cron: 0 9 * * *");
  });

  it("formulir dari tugas yang ada dapat disusun kembali menjadi spec yang sama", () => {
    for (const [kind, spec] of [
      ["interval", { every_minutes: 45 }],
      ["daily", { time: "06:15" }],
      ["weekly", { days: [1, 3], time: "18:00" }],
      ["cron", { expr: "5 4 * * *" }],
    ] as const) {
      expect(buildScheduleSpec(scheduleFormFrom({ schedule_kind: kind, schedule_spec: spec }))).toEqual(spec);
    }
  });
});
