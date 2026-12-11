// Memalsukan API push browser per keadaan (?state=off|on|blocked|install) sebelum skrip halaman jalan.
const state = localStorage.getItem("pwa-test-state") ?? "off";
const def = (target, key, value) => Object.defineProperty(target, key, { configurable: true, get: () => value });
try {
  localStorage.setItem("works.connection", JSON.stringify({ token: "x".repeat(40) }));
} catch {}
def(Notification, "permission", { off: "default", on: "granted", blocked: "denied", install: "default" }[state]);
const subscription = { toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "a", auth: "b" } }), unsubscribe: async () => true };
const registration = { pushManager: { getSubscription: async () => (state === "on" ? subscription : null), subscribe: async () => subscription } };
def(navigator, "serviceWorker", { register: async () => registration, ready: Promise.resolve(registration) });
if (state === "install") def(navigator, "userAgent", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1");
