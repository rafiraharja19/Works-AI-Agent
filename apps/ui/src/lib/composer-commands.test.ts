import { describe, expect, it } from "vitest";
import { availableCommands, combineCommand, commandLabel, COMPOSER_COMMANDS, filterCommands, tokenizeComposer, type ComposerCommand } from "@/lib/composer-commands";

const all = Object.fromEntries(COMPOSER_COMMANDS.map((command) => [command.id, true]));
const plugins = [{ command: "/pack:review", description: "Review" }, { command: "/pack:bare", description: "" }];
const commands = availableCommands(all, { plugins });
const get = (name: string) => commands.find((command) => command.name === name)!;
const skill: ComposerCommand = { ...get("/pack:review"), id: "skill", name: "/skill", group: "skills", combine: "skill" };
const names = (list: ComposerCommand[]) => list.map((command) => command.name);

describe("command list", () => {
  it("keeps the labels and order of the old menu", () => {
    const shown = availableCommands({ btw: true, compact: true, model: true, learn: true, goal: true, bg: true, plan: true, manual: true, auto: true }, { plugins });
    expect(shown.map(commandLabel)).toEqual([
      "Create a reminder",
      "My personal reminders",
      "Explain something",
      "/btw: side question",
      "/compact: summarize earlier messages",
      "/model: choose the model for this chat",
      "/learn: learn a skill from a folder or web page",
      "/goal: keep working until a goal is done",
      "/bg: run a task in the background",
      "/plan: research and plan, change nothing",
      "/manual: ask before every risky action",
      "/auto: run safe actions on its own",
      "/pack:review: Review",
      "/pack:bare",
    ]);
    expect(get("/plan").insertText).toBe("/plan ");
    expect(get("/goal").insertText).toBe("/goal ");
  });
  it("leaves out commands without a handler", () => {
    expect(availableCommands({}).map((command) => command.group)).toEqual(["openers", "openers", "openers"]);
  });
  it("hides every slash command on web remote", () => {
    expect(availableCommands(all, { plugins, remote: true }).filter((command) => command.name.startsWith("/"))).toEqual([]);
  });
  it("carries the KB-6 items and required arguments", () => {
    expect(names(commands.filter((command) => command.group === "works"))).toEqual(["Add files", "Usage", "New document", "Schedule a task"]);
    expect(names(commands.filter((command) => command.requiresArg))).toEqual(["/learn", "/goal", "/bg"]);
  });
});

describe("filterCommands", () => {
  it("lists everything for a lone slash and filters by label", () => {
    expect(filterCommands(commands, "/")).toHaveLength(commands.length);
    expect(names(filterCommands(commands, "/GOAL"))).toEqual(["/goal"]);
    expect(names(filterCommands(commands, "/side question"))).toEqual(["/btw"]);
  });
  it.each(["", "hello /goal", "https://example.com/a", "/home/user/file", "//server/share", "/goal fix tests", "/learn https://example.com"])("is empty for %j", (text) => {
    expect(filterCommands(commands, text)).toEqual([]);
  });
});

describe("tokenizeComposer", () => {
  const tokens = (text: string) => tokenizeComposer(text, commands).map((token) => (token.type === "command" ? [token.command.name, token.start, token.end] : token.value));
  it("splits commands from text", () => {
    expect(tokens("/plan /goal clear")).toEqual([["/plan", 0, 5], " ", ["/goal", 6, 11], " clear"]);
    expect(tokens("use /pack:review\nnow")).toEqual(["use ", ["/pack:review", 4, 16], "\nnow"]);
  });
  it("leaves URLs, paths and unknown names as text", () => {
    for (const text of ["https://x.com/goal", "/goal/file", "a/plan", "/goals", "/nothing"]) expect(tokens(text)).toEqual([text]);
  });
});

describe("combineCommand (plan §3)", () => {
  const check = (active: ComposerCommand[], next: ComposerCommand) => {
    const result = combineCommand(active, next);
    return "disabled" in result ? result.disabled : (result.replaces?.name ?? "ok");
  };
  it("mode: one, replaced; with everything except /bg", () => {
    expect(check([get("/plan")], get("/auto"))).toBe("/plan");
    expect(check([get("/model"), get("/goal"), skill], get("/plan"))).toBe("ok");
    expect(check([get("/bg")], get("/plan"))).toBe("Not available with /bg");
    expect(check([get("/plan")], get("/bg"))).toBe("Not available with /plan");
  });
  it("model: one, replaced; with everything except /bg", () => {
    expect(check([get("/model")], get("/model"))).toBe("/model");
    expect(check([get("/plan"), get("/compact"), skill], get("/model"))).toBe("ok");
    expect(check([get("/bg")], get("/model"))).toBe("Not available with /bg");
    expect(check([get("/model"), get("/goal")], get("/bg"))).toBe("Not available with /model");
  });
  it("main task: one, the new one replaces it", () => {
    const tasks = ["/goal", "/bg", "/learn", "/compact", "/btw", "/pack:review"];
    for (const current of tasks) for (const next of tasks) expect(check([get(current)], get(next))).toBe(current);
  });
  it("skill: many, but not with /learn, /compact or /btw", () => {
    expect(check([skill, get("/goal")], skill)).toBe("ok");
    expect(check([get("/bg")], skill)).toBe("ok");
    for (const name of ["/learn", "/compact", "/btw"]) {
      expect(check([get(name)], skill)).toBe(`Not available with ${name}`);
      expect(check([skill], get(name))).toBe("Not available with /skill");
    }
  });
  it("openers and Works items are not chips", () => {
    expect(check([get("/bg")], get("Create a reminder"))).toBe("ok");
    expect(check([get("/bg")], get("Usage"))).toBe("ok");
  });
});
