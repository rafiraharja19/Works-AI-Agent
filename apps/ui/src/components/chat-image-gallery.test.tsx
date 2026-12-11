// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
vi.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

import { ChatImageGallery } from "@/components/chat-image-gallery";

const make = (url: string) => ({ title: "B-52", image_url: url, thumbnail_url: url, source_url: url, source_domain: "img.example.com", width: null, height: null });

beforeEach(() => {
  apiFetch.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:fake");
});
afterEach(cleanup);

describe("ChatImageGallery", () => {
  it("loads photos through the local proxy as blob URLs, never the remote https URL", async () => {
    apiFetch.mockResolvedValue({ blob: () => Promise.resolve(new Blob(["x"])) });
    const url = "https://img.example.com/ok.jpg";
    const { container } = render(<ChatImageGallery images={[make(url)]} />);
    await waitFor(() => expect(container.querySelector("img")).toBeTruthy());
    expect(container.querySelector("img")!.getAttribute("src")).toBe("blob:fake");
    expect(apiFetch).toHaveBeenCalledWith(`/api/web-images?u=${encodeURIComponent(url)}`);
  });

  it("shows a hint when every image fails to load", async () => {
    apiFetch.mockRejectedValue(new Error("404"));
    render(<ChatImageGallery images={[make("https://img.example.com/bad.jpg")]} />);
    await waitFor(() => expect(screen.getByText(/couldn’t be loaded/)).toBeTruthy());
  });

  it("renders nothing without images", () => {
    const { container } = render(<ChatImageGallery images={[]} />);
    expect(container.textContent).toBe("");
  });
});
