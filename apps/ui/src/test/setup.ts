// Dipakai semua berkas tes (vite.config.ts → test.setupFiles).
// Tes node murni tidak butuh Testing Library, jadi hanya lingkungan DOM yang memuatnya.
if (typeof document !== "undefined") {
  const { configure } = await import("@testing-library/react");
  // Bawaan 1000 ms. Pada runner CI yang sibuk, tes pertama tiap berkas (impor dingin + render router + kueri) pernah melewatinya dan `findBy*` gagal "Unable to find ..." (PR 344/353, 2026-11-09). 5000 ms pun terlewati pada runner yang sangat padat (PR 687-696, 2026-11-18/19: findBy gagal di ~5,5 dtk pada tes yang lulus di mesin lega), maka 15000 ms; masih di bawah testTimeout 30 dtk dan tes yang memang salah tetap gagal jelas.
  configure({ asyncUtilTimeout: 15_000 });
}
export {};
