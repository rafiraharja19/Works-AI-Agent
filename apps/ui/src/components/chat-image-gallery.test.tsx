// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatImageGallery } from "@/components/chat-image-gallery";

afterEach(cleanup);
const image = { title: "B-52", image_url: "https://img.example.com/a.jpg", thumbnail_url: "https://img.example.com/a.jpg", source_url: "https://img.example.com/a.jpg", source_domain: "img.example.com", width: null, height: null };

describe("ChatImageGallery", () => {
  it("shows a hint when every image fails to load", () => {
    const { container } = render(<ChatImageGallery images={[image]} />);
    fireEvent.error(container.querySelector("img")!);
    expect(screen.getByText(/Images blocked/)).toBeTruthy();
  });

  it("renders nothing without images", () => {
    const { container } = render(<ChatImageGallery images={[]} />);
    expect(container.textContent).toBe("");
  });
});
