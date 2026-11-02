// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { channelOf, groupByChannel, readCollapsedChannels, writeCollapsedChannels } from "@/lib/conversation-channels";

beforeEach(() => window.localStorage.clear());

describe("conversation channels (14b.2c)", () => {
  it("maps origin_channel to a group; unknown and missing values are desktop", () => {
    expect(channelOf({ origin_channel: "web-remote" })).toBe("desktop");
    expect(channelOf({})).toBe("desktop");
    expect(channelOf({ origin_channel: "telegram" })).toBe("telegram");
    expect(channelOf({ origin_channel: "scheduler" })).toBe("automations");
    expect(channelOf({ origin_channel: "webhook" })).toBe("automations");
  });

  it("groups in a fixed order and drops empty groups", () => {
    const rows = [{ origin_channel: "email" as const }, { origin_channel: "desktop" as const }, { origin_channel: "email" as const }, { origin_channel: "webhook" as const }];
    expect(groupByChannel(rows).map((group) => [group.id, group.rows.length])).toEqual([["desktop", 1], ["email", 2], ["automations", 1]]);
  });

  it("remembers collapsed groups and ignores garbage", () => {
    expect(readCollapsedChannels()).toEqual([]);
    writeCollapsedChannels(["telegram", "email"]);
    expect(readCollapsedChannels()).toEqual(["telegram", "email"]);
    window.localStorage.setItem("works.channelCollapsed", '["nope", 3, "email"]');
    expect(readCollapsedChannels()).toEqual(["email"]);
    window.localStorage.setItem("works.channelCollapsed", "{bad");
    expect(readCollapsedChannels()).toEqual([]);
  });
});
