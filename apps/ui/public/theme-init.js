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
      chatWidth: ["data-chat-width", ["medium", "narrow", "wide"]],
      settingsSize: ["data-settings-size", ["medium", "small", "large", "fullscreen"]],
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
      var legacyRaw = window.localStorage.getItem("works.textSize");
      if (legacyRaw !== null) saved = { textSize: legacyRaw };
    }
    for (var key in fields) {
      var values = fields[key][1];
      if (values.indexOf(saved[key]) > 0) root.setAttribute(fields[key][0], saved[key]);
    }
    // Transcript text size: logika sama dengan parseTextSize di src/lib/appearance.ts (10-28 px, bawaan 16).
    var legacyMap = { xs: 12, sm: 14, md: 16, lg: 18, small: 14, default: 16, large: 18 };
    var ts = 16;
    var rawTs = saved.textSize;
    if (typeof rawTs === "number" && isFinite(rawTs) && rawTs > 0) {
      ts = Math.min(28, Math.max(10, Math.round(rawTs)));
    } else if (typeof rawTs === "string") {
      var trimmedTs = rawTs.trim().toLowerCase();
      if (Object.prototype.hasOwnProperty.call(legacyMap, trimmedTs)) {
        ts = legacyMap[trimmedTs];
      } else {
        var m = /^(\d+(?:\.\d+)?)\s*(?:px)?$/.exec(trimmedTs);
        if (m) {
          var parsedTs = Number(m[1]);
          if (isFinite(parsedTs) && parsedTs > 0) ts = Math.min(28, Math.max(10, Math.round(parsedTs)));
        }
      }
    }
    if (ts !== 16) {
      root.setAttribute("data-text-size", String(ts));
      root.style.setProperty("--chat-body-size", ts + "px");
    }
    // Settings fullscreen: setara dengan FULLSCREEN_SETTINGS_VARS di src/lib/appearance.ts.
    if (saved.settingsSize === "fullscreen") {
      root.style.setProperty("--settings-w", "100vw");
      root.style.setProperty("--settings-h", "100vh");
      root.style.setProperty("--settings-top", "calc(var(--window-controls-h) + 8px)");
      root.style.setProperty("--settings-shift", "0px");
      root.style.setProperty("--settings-room", "calc(var(--window-controls-h) + 16px)");
    }
    // UI font kustom/OS (Fase 28.3): logika sama dengan applyAppearance di src/lib/appearance.ts.
    var uf = saved.uiFontFamily;
    if (typeof uf === "string" && uf.length <= 120 && /^[A-Za-z0-9 ,"'-]*$/.test(uf)) {
      var uiCss = uf
        .split(",")
        .map(function (p) { return p.trim().replace(/^["']|["']$/g, ""); })
        .filter(Boolean)
        .map(function (n) { return '"' + n + '"'; })
        .join(", ");
      if (uiCss) {
        root.setAttribute("data-ui-font-custom", "");
        root.style.setProperty("--font-sans", uiCss + ', "Inter Variable", "Inter", ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
        root.style.setProperty("--font-display", "var(--font-sans)");
      }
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
