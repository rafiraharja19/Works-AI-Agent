// 32.3: jendela Electron TANPA preload Works, jadi UI mengira ini peramban remote (isRemoteBrowser). Hanya untuk tangkapan layar.
const { app, BrowserWindow } = require("electron");
const { join } = require("node:path");
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 1280, height: 900, show: true, webPreferences: { preload: join(__dirname, "pwa-card-preload.cjs"), contextIsolation: false, sandbox: false } });
  void win.loadURL(process.env.PWA_URL);
});
app.on("window-all-closed", () => app.quit());
