import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

async function load(entry) {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
    external: ["lucide-react"],
  });
  const code = bundle.outputFiles[0].text.replace(
    /import\s*\{([^}]*)\}\s*from\s*"lucide-react";/g,
    (_m, names) =>
      names
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean)
        .map((n) => `const ${n.split(" as ").pop().trim()} = () => null;`)
        .join("\n"),
  );
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const frame = await load("../src/lib/files/camera/capture-frame.ts");
const controller = await load("../src/lib/files/camera/controller.ts");

// ---------- scaleToFit ----------
assert.deepEqual(frame.scaleToFit(4000, 3000), { width: 2000, height: 1500 });
assert.deepEqual(frame.scaleToFit(3000, 4000), { width: 1500, height: 2000 });
assert.deepEqual(frame.scaleToFit(800, 600), { width: 800, height: 600 }, "tidak diperbesar");
assert.deepEqual(frame.scaleToFit(2000, 2000), { width: 2000, height: 2000 }, "tepat di batas");
assert.deepEqual(frame.scaleToFit(1920, 1080), { width: 1920, height: 1080 });

// ---------- photoFileName ----------
const when = new Date(2026, 9, 2, 9, 5, 7); // 2 Okt 2026 09:05:07 lokal
assert.equal(frame.photoFileName(when), "foto-20261002-090507.jpg");
assert.equal(frame.photoFileName(when, 1), "foto-20261002-090507.jpg");
assert.equal(frame.photoFileName(when, 3), "foto-20261002-090507-3.jpg");

// ---------- captureFrame (kanvas palsu) ----------
let drawn;
globalThis.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: (...args) => (drawn = args) }),
    toBlob: (cb, type, quality) => {
      drawn.type = type;
      drawn.quality = quality;
      cb(new Blob(["jpeg"], { type }));
    },
  }),
};
const file = await frame.captureFrame({ videoWidth: 4000, videoHeight: 3000 }, { sequence: 2, now: when });
assert.equal(file.name, "foto-20261002-090507-2.jpg");
assert.equal(file.type, "image/jpeg");
assert.equal(drawn.type, "image/jpeg");
assert.equal(drawn.quality, 0.85);
assert.deepEqual(drawn.slice(1), [0, 0, 2000, 1500], "digambar tanpa mirror, ukuran diperkecil");

await assert.rejects(() => frame.captureFrame({ videoWidth: 0, videoHeight: 0 }), /isn.t ready/);

// ---------- controller ----------
await assert.rejects(() => controller.requestCamera(3), (e) => e.code === "unavailable", "tanpa host => unavailable");

let received;
const unregister = controller.registerCameraHost((request) => (received = request));
const pending = controller.requestCamera(3);
assert.equal(received.maxShots, 3);
// permintaan kedua saat sibuk => [] (tidak membuka dialog ganda)
assert.deepEqual(await controller.requestCamera(3), []);
const f = { name: "x.jpg" };
received.resolve([f]);
assert.deepEqual(await pending, [f]);

// setelah selesai, bisa dibuka lagi; reject meneruskan FileSourceError
const again = controller.requestCamera(1);
received.reject(Object.assign(new Error("denied"), { code: "denied" }));
await assert.rejects(() => again, (e) => e.code === "denied");

// host terbaru menang; lepas host
let second;
const unregister2 = controller.registerCameraHost((r) => (second = r));
const third = controller.requestCamera(2);
assert.ok(second, "host terbaru dipakai");
second.resolve([]);
await third;
unregister2();
unregister();
assert.equal(controller.hasCameraHost(), false);

// ---------- cameraSource ----------
const { cameraSource } = await load("../src/lib/files/sources/camera.ts");
assert.equal(cameraSource.id, "camera");
assert.equal(cameraSource.disabled({ maxFiles: 0 }), true, "slot habis => nonaktif");
assert.equal(cameraSource.disabled({ maxFiles: 3 }), false);
assert.equal(cameraSource.disabled({}), false, "tanpa batas => aktif");
assert.equal(cameraSource.available(), false, "tanpa window/mediaDevices (node) => tidak tersedia");

console.log("test-camera-capture: OK");
