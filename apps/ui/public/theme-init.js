// Memasang data-theme sebelum CSS dimuat agar tidak ada kilatan tema. Dimuat sebagai berkas (bukan skrip inline) karena CSP aplikasi
// melarang skrip inline. Logika ini harus setara dengan applyTheme di src/lib/theme.ts dan applyAppearance di src/lib/appearance.ts
// (dijaga theme.test.ts dan appearance.test.ts). Daftar nilai di bawah harus sama dengan APPEARANCE_FIELDS.
(function () {
  var root = document.documentElement;
  try {
    var choice = window.localStorage.getItem("works.theme");
    if (choice !== "light" && choice !== "dark" && choice !== "tasku-light") choice = "system";
    var dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    var theme = choice === "tasku-light" ? "tasku-light" : dark ? "dark" : "light";
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme === "dark" ? "dark" : "light";
  } catch (_) {
    root.setAttribute("data-theme", "dark");
  }
  try {
    var fields = {
      textSize: ["data-text-size", ["md", "xs", "sm", "lg"]],
      chatWidth: ["data-chat-width", ["medium", "narrow", "wide"]],
      settingsSize: ["data-settings-size", ["medium", "small", "large"]],
      uiFont: ["data-ui-font", ["default", "system", "serif"]],
      responseFont: ["data-response-font", ["serif", "match", "sans", "system"]],
      motion: ["data-motion", ["system", "reduced", "full"]],
      codeFontSize: ["data-code-size", ["13", "11", "12", "14", "15", "16"]],
      cardSize: ["data-card-size", ["default", "small", "large"]],
    };
    var stored = window.localStorage.getItem("works.appearance");
    var saved = {};
    if (stored !== null) {
      saved = JSON.parse(stored);
      if (!saved || typeof saved !== "object") saved = {};
    } else {
      var legacy = { small: "sm", large: "lg" }[window.localStorage.getItem("works.textSize")];
      if (legacy) saved = { textSize: legacy };
    }
    for (var key in fields) {
      var values = fields[key][1];
      if (values.indexOf(saved[key]) > 0) root.setAttribute(fields[key][0], saved[key]);
    }
    // Code font: logika sama dengan codeFontCss/CODE_FONT_PATTERN di src/lib/appearance.ts.
    var cf = saved.codeFont;
    if (typeof cf === "string" && cf.length <= 120 && /^[A-Za-z0-9 ,"'-]*$/.test(cf)) {
      var css = cf
        .split(",")
        .map(function (p) { return p.trim().replace(/^["']|["']$/g, ""); })
        .filter(Boolean)
        .map(function (n) { return '"' + n + '"'; })
        .join(", ");
      if (css) {
        root.setAttribute("data-code-font", "");
        root.style.setProperty("--font-code-user", css);
      }
    }
  } catch (_) {
    // JSON rusak atau penyimpanan diblokir: bawaan (tanpa atribut)
  }
  try {
    // Interface text size: nilai harus sama dengan UI_SIZE_VALUES di src/lib/ui-size.ts.
    var uiSize = window.localStorage.getItem("works.uiSize");
    if (uiSize === "small" || uiSize === "large") root.setAttribute("data-ui-size", uiSize);
  } catch (_) {
    // penyimpanan diblokir: bawaan
  }
})();
