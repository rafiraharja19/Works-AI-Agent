// Skrip yang berjalan DI DALAM iframe sandbox (origin opak) runner Python. Satu sumber untuk dua jalur:
//  - browser biasa: disisipkan inline ke `srcdoc` (lihat python-runner.ts);
//  - aplikasi desktop: dilayani sebagai dokumen statis /python-frame.html + /python-frame.js, karena CSP aplikasi melarang
//    skrip inline (srcdoc mewarisi CSP induk). Jangan merujuk apa pun di luar berkas ini.
(function () {
  var channel = "";
  var worker = null;
  function toParent(message) {
    parent.postMessage(Object.assign({}, message, { channel: channel }), "*");
  }
  window.addEventListener("message", function (event) {
    var data = event.data;
    if (!data || event.source !== parent) return;
    if (data.type === "init" && !worker) {
      channel = String(data.channel);
      var source = String(data.workerSource);
      // Pyodide >= 314 hanya mendukung module worker. Di origin opak (iframe sandbox), module worker dari blob URL
      // gagal dimuat, sedangkan data URL berhasil (diuji 2026-10-04), jadi data URL dipakai langsung.
      worker = new Worker("data:text/javascript;charset=utf-8," + encodeURIComponent(source), { type: "module" });
      worker.onmessage = function (inner) {
        toParent(inner.data);
      };
      worker.onerror = function (inner) {
        toParent({ type: "fatal", message: String(inner.message || "worker error") });
      };
      worker.postMessage({ type: "boot", indexURL: data.indexURL });
      return;
    }
    if (data.channel === channel && worker) worker.postMessage(data);
  });
  parent.postMessage({ type: "iframe-ready" }, "*");
})();
