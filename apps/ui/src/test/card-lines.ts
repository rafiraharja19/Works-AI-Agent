/** Pemisah horizontal di badan kartu yang tidak menjorok (works-design.md §4.1 K1): tanpa `mx-5` di dirinya atau di pembungkusnya. */
export function fullBleedLines(container: HTMLElement): string[] {
  return [...container.querySelectorAll("[data-card-body] *")]
    .filter((el) => /(^|\s)border-t(\s|-\[|$)/.test(el.getAttribute("class") ?? "") && !el.closest("[data-card-body] .mx-5"))
    .map((el) => el.getAttribute("class") ?? "");
}
