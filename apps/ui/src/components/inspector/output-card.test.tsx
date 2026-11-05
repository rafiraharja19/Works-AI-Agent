// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ArtifactEntry } from "@/components/chat-artifact-panel";
import { FilesCard } from "@/components/inspector/files-card";
import { OutputCard } from "@/components/inspector/output-card";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);

const image: ArtifactEntry = { id: "m1:0", messageId: "m1", artifact: { type: "image", title: "A cat", storage_path: "ai-generated/c1/cat.png" } };
const doc: ArtifactEntry = { id: "m1:1", messageId: "m1", artifact: { type: "document", title: "Notes" } };

describe("OutputCard (N14b-60)", () => {
  it("tampil dengan data", async () => {
    renderWithApp(<OutputCard entries={[image, doc]} />);
    expect(await screen.findByText("cat.png")).toBeTruthy();
    expect(screen.queryByText("Notes")).toBeNull();
  });

  it("tersembunyi tanpa data", () => {
    const { container } = renderWithApp(<OutputCard entries={[doc]} />);
    expect(container.querySelector("section")).toBeNull();
  });

  it("tanpa duplikat dengan FilesCard", async () => {
    renderWithApp(
      <>
        <OutputCard entries={[image, doc]} />
        <FilesCard messages={[]} entries={[image, doc]} onOpenArtifact={() => {}} />
      </>,
    );
    await screen.findByText("cat.png");
    expect(screen.getAllByText("cat.png")).toHaveLength(1);
    expect(screen.queryByText("A cat")).toBeNull();
    expect(screen.getByText("Notes")).toBeTruthy();
  });
});
