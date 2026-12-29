// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ConfirmDialog } from "@/components/confirm-dialog";

afterEach(cleanup);

/** Item menu hilang begitu dipilih; fokus sesudah Cancel harus kembali ke tombol yang membuka menunya. */
function FromMenu() {
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onKeyDown={() => setMenu(true)}>
        More
      </button>
      {menu ? (
        <div role="menu">
          <div
            role="menuitem"
            tabIndex={-1}
            onKeyDown={() => {
              setMenu(false);
              setOpen(true);
            }}
          >
            Delete…
          </div>
        </div>
      ) : null}
      <ConfirmDialog open={open} onOpenChange={setOpen} title="Delete note?" description="Gone for good." confirmLabel="Delete" cancelLabel="Cancel" onConfirm={() => {}} />
    </>
  );
}

describe("ConfirmDialog", () => {
  it("returns focus to the menu button after Cancel", async () => {
    render(<FromMenu />);
    const more = screen.getByRole("button", { name: "More" });
    fireEvent.keyDown(more, { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("menuitem"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(more));
  });
});
