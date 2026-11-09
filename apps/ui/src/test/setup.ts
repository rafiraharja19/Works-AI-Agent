// Dipakai semua berkas tes (vite.config.ts → test.setupFiles).
// Tes node murni tidak butuh Testing Library, jadi hanya lingkungan DOM yang memuatnya.
if (typeof document !== "undefined") {
  const { configure } = await import("@testing-library/react");
  // Bawaan 1000 ms. Pada runner CI yang sibuk, tes pertama tiap berkas (impor dingin + render router + kueri) pernah melewatinya dan `findBy*` gagal "Unable to find ..." (PR 344/353, 2026-11-09). 5000 ms masih jauh di bawah testTimeout 30 dtk.
  configure({ asyncUtilTimeout: 5000 });
}
export {};
