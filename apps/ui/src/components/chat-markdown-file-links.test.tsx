/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as filePreview from "@/lib/file-preview";
import { FileLinkScope } from "./chat-file-link";
import { ChatMarkdown } from "./chat-markdown";

const openFile = vi.fn();
const openWindow = vi.fn();
let inTab: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  inTab = vi.spyOn(filePreview, "openFileInTab").mockImplementation(() => {});
  window.works = { desktop: { files: {}, openFile, openFolder: openFile } as never };
  vi.stubGlobal("open", openWindow);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete window.works;
});

const hrefs = () => [...document.querySelectorAll("a")].map((a) => a.getAttribute("href"));

describe("ChatMarkdown: tautan berkas (34.18c)", () => {
  it.each([
    ["[plan](docs/plan.md)", "docs/plan.md", undefined],
    ["[plan](D:\\Garden\\a.ts:5)", "D:\\Garden\\a.ts", 5],
    ["[plan](<D:/My Docs/a.ts>)", "D:/My Docs/a.ts", undefined],
    ["[plan](file:///D:/Garden/a.ts)", "D:/Garden/a.ts", undefined],
    ["see `src/plan.ts:12`", "src/plan.ts", 12],
  ])("%s membuka tab sementara, tanpa href", (text, path, line) => {
    render(<ChatMarkdown text={text} />);
    fireEvent.click(screen.getByRole("button", { name: /plan/ }));
    expect(inTab).toHaveBeenCalledWith(path, { line, preview: true });
    expect(hrefs()).toEqual([]);
    expect(openFile).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it.each([
    "[x](javascript:alert(1))",
    "[x](data:text/html,a.html)",
    "[x](vbscript:a.vbs)",
    "[x](\\\\\\\\server\\\\share\\\\a.ts)",
    "[x](//server/share/a.ts)",
    "[x](file://server/share/a.ts)",
    "[x](docs/readme)",
    "`\\\\server\\share\\a.ts`",
    "`console.log`",
  ])("%s tetap teks biasa", (text) => {
    render(<ChatMarkdown text={text} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(hrefs()).toEqual([]);
  });

  it("tautan web tetap tautan; backtick di dalam tautan tidak membuat tombol bersarang", () => {
    render(<ChatMarkdown text={"[`src/a.ts`](src/a.ts) dan [`b.ts`](https://example.com/b.ts)"} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /b\.ts/ }).getAttribute("href")).toBe("https://example.com/b.ts");
  });

  it("di luar desktop, jalur tampil sebagai teks tanpa href", () => {
    delete window.works;
    render(<ChatMarkdown text={"[plan](docs/plan.md) `src/a.ts`"} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(hrefs()).toEqual([]);
  });

  it("tautan membawa percakapan pemilik teks; jendela pop-out (tanpa tab) tidak membuat tautan", () => {
    const view = render(
      <FileLinkScope conversationId="c2">
        <ChatMarkdown text={"[plan](docs/plan.md)"} />
      </FileLinkScope>,
    );
    fireEvent.click(screen.getByRole("button", { name: "plan" }));
    expect(inTab).toHaveBeenCalledWith("docs/plan.md", { line: undefined, preview: true, conversationId: "c2" });
    view.rerender(
      <FileLinkScope conversationId={false}>
        <FileLinkScope conversationId="c2">
          <ChatMarkdown text={"[plan](docs/plan.md) `src/a.ts`"} />
        </FileLinkScope>
      </FileLinkScope>,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(hrefs()).toEqual([]);
  });

  it("fileLinks={false} (isi berkas) tidak mengubah apa pun", () => {
    render(<ChatMarkdown fileLinks={false} text={"[plan](docs/plan.md) `src/a.ts`"} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(hrefs()).toEqual(["docs/plan.md"]);
  });
});
