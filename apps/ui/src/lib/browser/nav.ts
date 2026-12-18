/**
 * Riwayat tab browser dengan halaman awal (New tab) sebagai entri pertama. Halaman awal bukan entri `webContents`
 * (ia dirender UI Works), jadi back dari entri riwayat pertama menyembunyikan view dan menampilkannya; forward dari sana menampilkan view lagi.
 */
export type HomeNav = {
  /** Tab dimulai dari halaman awal (situs dibuka dari sana), jadi halaman awal ada di belakang entri pertama. */
  homeOrigin: boolean;
  /** Halaman awal sedang tampil (view web tersembunyi, riwayatnya utuh). */
  atHome: boolean;
};
export type HistoryView = { canGoBack: boolean; canGoForward: boolean };
export type NavDirection = "back" | "forward";
export type NavAction = "history-back" | "history-forward" | "show-home" | "leave-home" | "none";

export const canNavBack = (home: HomeNav, view: HistoryView) => !home.atHome && (view.canGoBack || home.homeOrigin);
export const canNavForward = (home: HomeNav, view: HistoryView) => home.atHome || view.canGoForward;

export function planNav(direction: NavDirection, home: HomeNav, view: HistoryView): NavAction {
  if (direction === "back") {
    if (!canNavBack(home, view)) return "none";
    return view.canGoBack ? "history-back" : "show-home";
  }
  if (!canNavForward(home, view)) return "none";
  return home.atHome ? "leave-home" : "history-forward";
}
