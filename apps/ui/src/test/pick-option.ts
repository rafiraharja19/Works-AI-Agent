import { fireEvent, screen, within } from "@testing-library/react";

/**
 * Memilih opsi pada `Select`/`Combobox` Works (14b.17a), pengganti `userEvent.selectOptions` untuk `<select>` bawaan:
 * buka pemicu `role="combobox"` bernama `name`, lalu klik opsi `label`. Untuk `Combobox` ketik dulu bila `filter` diberikan.
 * Jika tidak ada opsi dengan label itu, melempar galat (seperti `selectOptions`).
 */
export function pickOption(name: string | RegExp, label: string | RegExp, options: { filter?: string } = {}) {
  fireEvent.click(screen.getByRole("combobox", { name }));
  if (options.filter !== undefined) fireEvent.change(screen.getByRole("textbox", { name: "Filter options" }), { target: { value: options.filter } });
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: label }));
}

/** Teks pemicu `Select` sekarang (label opsi terpilih atau placeholder). */
export function selectedLabel(name: string | RegExp): string {
  return screen.getByRole("combobox", { name }).textContent?.trim() ?? "";
}
