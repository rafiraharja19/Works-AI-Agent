import { describe, expect, it } from "vitest";
import { artifactFallbackText, legacyToSegments, segmentsForMessage } from "@/lib/chat-segments";

describe("chat-segments (25c.4)", () => {
  it("never emits legacy 'This visual can't be shown' text in artifactFallbackText", () => {
    const cases: Array<Record<string, unknown>> = [
      { type: "unknown", title: "Empty Artifact" },
      { type: "table", title: "Sales", columns: ["Month", "Total"], rows: [["Jan", 10]] },
      { type: "chart", title: "Growth", categories: ["Q1", "Q2"], series: [{ name: "Rev", values: [10, 20] }] },
      {
        type: "options-card",
        title: "Approach Options",
        options: [
          { title: "Option A", description: "Fast", bullets: ["Low risk"] },
          { title: "Option B", description: "Full", bullets: ["Clean slate"] },
        ],
      },
      { type: "document", title: "Notes", content: "Hello world" },
      {},
    ];

    for (const artifact of cases) {
      const text = artifactFallbackText(artifact);
      expect(text.toLowerCase()).not.toContain("this visual can't be shown");
    }
  });

  it("formats options-card artifacts cleanly in artifactFallbackText", () => {
    const text = artifactFallbackText({
      type: "options-card",
      title: "Approach Options",
      options: [
        { title: "Refactor", description: "Low risk", bullets: ["Step 1"] },
        { title: "Rewrite", description: "High risk", bullets: ["Step 2"] },
      ],
    });
    expect(text).toContain("**Approach Options**");
    expect(text).toContain("1. **Refactor**");
    expect(text).toContain("Low risk");
    expect(text).toContain("- Step 1");
    expect(text).toContain("2. **Rewrite**");
  });

  it("adapts legacy text + artifacts into segments", () => {
    const segments = segmentsForMessage({
      text: "Summary",
      artifacts: [{ type: "options-card", title: "Approach Options", options: [] }],
    });
    expect(segments).toHaveLength(2);
    expect(segments[0]?.type).toBe("markdown");
    expect(segments[1]?.type).toBe("artifact_ref");
  });

  it("maps parametric-chart to chart segment in legacyToSegments", () => {
    const segments = legacyToSegments("", [{ type: "parametric-chart", title: "Curve" }]);
    expect(segments).toHaveLength(1);
    expect(segments[0]?.type).toBe("chart");
  });
});
