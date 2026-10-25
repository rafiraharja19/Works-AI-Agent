import { describe, expect, it } from "vitest";
import { parseGoalCommand } from "@/lib/goal-command";

describe("parseGoalCommand", () => {
  it("sets a goal from the text after /goal", () => {
    expect(parseGoalCommand("/goal Summarise the three reports and compare them")).toEqual({ kind: "set", text: "Summarise the three reports and compare them" });
    expect(parseGoalCommand("  /GOAL tidy the notes  ")).toEqual({ kind: "set", text: "tidy the notes" });
  });
  it("shows the status without text and clears with clear, stop, off or cancel", () => {
    expect(parseGoalCommand("/goal")).toEqual({ kind: "status" });
    expect(parseGoalCommand("/goal   ")).toEqual({ kind: "status" });
    for (const word of ["clear", "stop", "off", "Cancel"]) expect(parseGoalCommand(`/goal ${word}`)).toEqual({ kind: "clear" });
  });
  it("treats a longer sentence that merely starts with a keyword as a goal", () => {
    expect(parseGoalCommand("/goal stop wasting tokens on formatting")).toEqual({ kind: "set", text: "stop wasting tokens on formatting" });
  });
  it("ignores other text and similar command names", () => {
    expect(parseGoalCommand("/goals x")).toBeNull();
    expect(parseGoalCommand("please /goal x")).toBeNull();
  });
});
