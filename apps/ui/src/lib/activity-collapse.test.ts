// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { activityCommandSeq, currentActivityCommand, issueActivityCommand, subscribeActivityCommand } from "@/lib/activity-collapse";

/** 14b.5g / N14b-28: perintah Collapse all / Expand all untuk grup aktivitas: satu sumber sinyal, tanpa state per grup di luar komponen. */
describe("activity-collapse", () => {
  it("tiap perintah menaikkan nomor urut dan mengingat mode terakhir", () => {
    const before = activityCommandSeq();
    issueActivityCommand("collapse");
    expect(activityCommandSeq()).toBe(before + 1);
    expect(currentActivityCommand()).toBe("collapse");
    issueActivityCommand("expand");
    expect(activityCommandSeq()).toBe(before + 2);
    expect(currentActivityCommand()).toBe("expand");
  });

  it("pelanggan diberi tahu sekali per perintah dan bisa berhenti", () => {
    const listener = vi.fn();
    const stop = subscribeActivityCommand(listener);
    issueActivityCommand("collapse");
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    issueActivityCommand("expand");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
