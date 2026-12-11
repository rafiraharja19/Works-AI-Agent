import { apiJson, isRemoteBrowser } from "@/lib/api";

/** 32.3: Web Push dari halaman remote. Hanya `sw.js` yang mendaftar; izin hanya diminta dari ketukan tombol (ADR §11.5). */
export type PushState = "off" | "on" | "blocked" | "install" | "unsupported";

const SW_URL = "/sw.js";

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches === true || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Manifest dan service worker hanya untuk halaman remote, tidak untuk jendela desktop. */
export function setupPwa(): void {
  if (!isRemoteBrowser() || document.querySelector('link[rel="manifest"]')) return;
  const link = document.createElement("link");
  link.rel = "manifest";
  link.href = "/manifest.webmanifest";
  document.head.append(link);
}

function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register(SW_URL, { scope: "/" }).then(() => navigator.serviceWorker.ready);
}

/** Keadaan kartu. "on" bila izin ada dan langganan lokal ada; langganan yang ada dikirim ulang agar server pulih setelah pairing ulang. */
export async function readPushState(): Promise<PushState> {
  if (isIos() && !isStandalone()) return "install";
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  const existing = await (await registration()).pushManager.getSubscription();
  if (!existing) return "off";
  await sendSubscription(existing).catch(() => undefined);
  return "on";
}

function sendSubscription(subscription: PushSubscription): Promise<unknown> {
  return apiJson("/api/remote/push-subscription", { method: "POST", json: subscription.toJSON() });
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export class PushError extends Error {}

/** Dipanggil dari ketukan tombol. Melempar PushError berisi pesan Inggris yang aman ditampilkan. */
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission === "denied") return "blocked";
  if (permission !== "granted") return "off";
  let subscription: PushSubscription;
  try {
    const { public_key } = await apiJson<{ public_key: string }>("/api/remote/push-public-key");
    const reg = await registration();
    subscription = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(public_key) }));
  } catch {
    throw new PushError("Could not subscribe this device. Check the connection and try again.");
  }
  try {
    await sendSubscription(subscription);
  } catch {
    await subscription.unsubscribe().catch(() => undefined);
    throw new PushError("Works did not accept the subscription. Try again.");
  }
  return "on";
}

export async function disablePush(): Promise<void> {
  await apiJson("/api/remote/push-subscription", { method: "DELETE" });
  const subscription = await (await registration()).pushManager.getSubscription();
  await subscription?.unsubscribe();
}
