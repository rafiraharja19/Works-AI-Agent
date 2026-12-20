import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("urutan kartu Session rail (6.1)", () => {
  it("Environment, Context, Connectors, Changes, Background, Files, Sources; tanpa Output", () => {
    const source = readFileSync(new URL("../chat-pane-content.tsx", import.meta.url), "utf8");
    const rail = source.slice(source.indexOf("<SessionRail "), source.indexOf("</SessionRail>"));
    const order = ["<EnvironmentCard", "<ContextCard", "<ConnectorsCard", "<ChatFileChanges", "<BackgroundTasksCard", "<FilesCard", "<SourcesCard"].map((tag) => rail.indexOf(tag));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(rail).not.toContain("OutputCard");
  });
});
