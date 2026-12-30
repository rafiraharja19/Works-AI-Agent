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
      uiFont: ["data-ui-font", ["default", "system", "serif"]],
      responseFont: ["data-response-font", ["serif", "match", "sans", "system"]],
      motion: ["data-motion", ["system", "reduced", "full"]],
      codeFontSize: ["data-code-size", ["13", "11", "12", "14", "15", "16"]],
      cardSize: ["data-card-size", ["default", "small", "large"]],
      answers: ["data-answers", ["plain", "bubble"]],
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
    // UI font kustom/OS (Fase 28.3): logika sama dengan applyAppearance di src/lib/appearance.ts.
    var uf = saved.uiFontFamily;
    if (typeof uf === "string" && uf.length <= 120 && /^[A-Za-z0-9 ,"'-]*$/.test(uf)) {
      var uiCss = uf
        .split(",")
        .map(function (p) { return p.replace(/["']/g, "").trim(); })
        .filter(Boolean)
        .map(function (n) { return '"' + n + '"'; })
        .join(", ");
      if (uiCss) {
        root.setAttribute("data-ui-font-custom", "");
        root.style.setProperty("--font-sans", uiCss + ', "Geist", "Inter Variable", "Inter", ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
        root.style.setProperty("--font-display", "var(--font-sans)");
      }
    }
    // Code font: logika sama dengan codeFontCss/CODE_FONT_PATTERN di src/lib/appearance.ts.
    var cf = saved.codeFont;
    if (typeof cf === "string" && cf.length <= 120 && /^[A-Za-z0-9 ,"'-]*$/.test(cf)) {
      var css = cf
        .split(",")
        .map(function (p) { return p.replace(/["']/g, "").trim(); })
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
    // Pilihan "Interface text size" lama dipindah sekali ke UI zoom (36.0d): Small = 91%, Large = 110%. Peramban remote tidak punya zoom Works.
    var oldSize = window.localStorage.getItem("works.uiSize");
    var desktop = window.works && window.works.desktop;
    if (oldSize !== null && desktop && desktop.setZoom) {
      if (oldSize === "small") desktop.setZoom(-0.5);
      else if (oldSize === "large") desktop.setZoom(0.5);
      window.localStorage.removeItem("works.uiSize");
    }
  } catch (_) {
    // penyimpanan diblokir: bawaan
  }
})();
