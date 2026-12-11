// 32.3: service worker khusus Web Push. HANYA `push` dan `notificationclick`: tanpa `fetch`, tanpa Cache API/IndexedDB, tanpa mode offline.
// Isinya hanya judul + jumlah dari payload Declarative Web Push (ADR docs/ARCHITECTURE.md §11.3); tidak ada yang disimpan.
self.addEventListener("push", (event) => {
  let note = {};
  try {
    const data = event.data ? event.data.json() : {};
    note = data && typeof data.notification === "object" && data.notification ? data.notification : {};
  } catch (_error) {
    note = {};
  }
  const title = typeof note.title === "string" && note.title ? note.title.slice(0, 80) : "Works";
  const options = { data: { navigate: typeof note.navigate === "string" ? note.navigate : "" } };
  if (typeof note.body === "string") options.body = note.body.slice(0, 200);
  options.icon = "/icons/icon-192.png";
  options.tag = "works"; // notifikasi tertunda saling menggantikan (Topic di sisi pengirim)
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Hanya URL se-origin yang dibuka; selain itu halaman utama.
  let target = self.registration.scope + "#/inbox";
  try {
    const url = new URL(event.notification.data && event.notification.data.navigate, self.registration.scope);
    if (url.origin === self.location.origin) target = url.href;
  } catch (_error) {
    // payload tak valid: pakai #/inbox
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open && "navigate" in open) return open.navigate(target).then((client) => client && client.focus());
      return self.clients.openWindow(target);
    }),
  );
});
