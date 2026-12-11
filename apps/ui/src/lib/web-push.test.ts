// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { enablePush, readPushState } from "@/lib/web-push";

const apiJson = vi.fn();
vi.mock("@/lib/api", () => ({ apiJson: (...args: unknown[]) => apiJson(...args), isRemoteBrowser: () => true }));

afterEach(() => {
  vi.unstubAllGlobals();
  apiJson.mockReset();
});

function fakeBrowser(options: { permission: NotificationPermission; request?: NotificationPermission; subscribe?: () => Promise<unknown>; existing?: unknown }) {
  const pushManager = { getSubscription: vi.fn().mockResolvedValue(options.existing ?? null), subscribe: vi.fn(options.subscribe ?? (() => Promise.resolve({ toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x" }), unsubscribe: vi.fn() }))) };
  vi.stubGlobal("Notification", Object.assign(function () {}, { permission: options.permission, requestPermission: vi.fn().mockResolvedValue(options.request ?? options.permission) }));
  vi.stubGlobal("PushManager", function () {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: vi.fn().mockResolvedValue({}), ready: Promise.resolve({ pushManager }) } });
  return pushManager;
}

describe("web push", () => {
  it("reports blocked when permission is denied", async () => {
    fakeBrowser({ permission: "denied" });
    expect(await readPushState()).toBe("blocked");
  });

  it("reports off when permission was never asked", async () => {
    fakeBrowser({ permission: "default" });
    expect(await readPushState()).toBe("off");
  });

  it("enable: denial never subscribes", async () => {
    const manager = fakeBrowser({ permission: "default", request: "denied" });
    expect(await enablePush()).toBe("blocked");
    expect(manager.subscribe).not.toHaveBeenCalled();
  });

  it("enable: subscribes with the server key and posts the subscription", async () => {
    const manager = fakeBrowser({ permission: "default", request: "granted" });
    apiJson.mockImplementation((path: string) => Promise.resolve(path.endsWith("push-public-key") ? { public_key: "AQAB" } : {}));
    expect(await enablePush()).toBe("on");
    expect(manager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(apiJson).toHaveBeenCalledWith("/api/remote/push-subscription", expect.objectContaining({ method: "POST" }));
  });

  it("enable: subscribe failure throws a friendly error", async () => {
    fakeBrowser({ permission: "default", request: "granted", subscribe: () => Promise.reject(new Error("push service down")) });
    apiJson.mockResolvedValue({ public_key: "AQAB" });
    await expect(enablePush()).rejects.toThrow("Could not subscribe");
  });
});
