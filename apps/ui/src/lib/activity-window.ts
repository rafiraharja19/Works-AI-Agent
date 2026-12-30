/** 36.5: minta jendela Activity (tombol di toolbar Chat) terbuka saat toolbar itu berikutnya tampil. */
let requested = false;

export function requestActivityWindow() {
  requested = true;
}

export function consumeActivityWindowRequest() {
  const was = requested;
  requested = false;
  return was;
}
