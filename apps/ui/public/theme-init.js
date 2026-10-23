// Memasang data-theme sebelum CSS dimuat agar tidak ada kilatan tema. Dimuat sebagai berkas (bukan skrip inline) karena CSP aplikasi
// melarang skrip inline. Logika ini harus setara dengan applyTheme di src/lib/theme.ts (dijaga theme.test.ts).
(function () {
  var root = document.documentElement;
  try {
    var choice = window.localStorage.getItem("works.theme");
    if (choice !== "light" && choice !== "dark") choice = "system";
    var dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    var theme = dark ? "dark" : "light";
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme;
  } catch (_) {
    root.setAttribute("data-theme", "dark");
  }
})();
