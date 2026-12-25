/** Keputusan siklus hidup yang murni (mudah diuji): dialog Quit dan batas restart otomatis backend. */

/** Tugas yang masih berjalan menurut `GET /api/tasks`. */
export function runningTasks(tasks) {
  return (Array.isArray(tasks) ? tasks : []).filter((task) => task && task.status === "running" && typeof task.id === "string");
}

/** Opsi dialog Quit saat ada tugas berjalan; `cancelId` = tombol Cancel (juga dipakai saat dialog ditutup). */
export function quitDialogOptions(count) {
  return {
    type: "question",
    title: "Quit Works",
    message: `${count} task${count === 1 ? " is" : "s are"} running. Quit anyway?`,
    detail: "Quitting stops the running tasks and the local agent. Scheduled tasks will not run until Works is started again.",
    buttons: ["Stop tasks and quit", "Cancel"],
    defaultId: 1,
    cancelId: 1,
  };
}

/**
 * Batas restart otomatis setelah backend mati mendadak: paling banyak `max` kali dalam `windowMs`.
 * @param {number[]} history  waktu (ms) restart sebelumnya
 * @returns {{ allowed: boolean, history: number[] }}
 */
export function restartDecision(history, now, { max = 3, windowMs = 60_000 } = {}) {
  const recent = history.filter((time) => now - time < windowMs);
  if (recent.length >= max) return { allowed: false, history: recent };
  return { allowed: true, history: [...recent, now] };
}

/** Opsi dialog saat suntingan berkas yang belum disimpan akan hilang (34.19d, 34.19f). `count` 0 = jumlahnya tidak diketahui. */
export function unsavedDialogOptions(count, action = "Quit", stopped = false) {
  const lead = count ? `${count} file${count === 1 ? " has" : "s have"} unsaved changes` : "There are unsaved file changes";
  return {
    type: "warning",
    title: `${action} Works`,
    message: `${lead}. ${action} without saving?`,
    // Backend mati: Save dan Save a copy sama-sama butuh backend.
    detail: stopped
      ? "The file can\u2019t be saved while Works is stopped. To keep your changes, cancel and copy them into another app before restarting Works."
      : "To keep the changes, cancel and save the file first.",
    buttons: [`${action} without saving`, "Cancel"],
    defaultId: 1,
    cancelId: 1,
  };
}

/** `true` = boleh lanjut. `read` menanyai halaman; halaman macet tidak boleh menahan apa pun. */
export async function confirmUnsaved({ read, ask, action, stopped, timeoutMs = 2000 }) {
  let timer;
  const unsaved = await Promise.race([
    Promise.resolve(read()).catch(() => 0),
    new Promise((resolve) => (timer = setTimeout(resolve, timeoutMs, 0))),
  ]);
  clearTimeout(timer);
  return !(unsaved > 0) || (await ask(unsavedDialogOptions(unsaved, action, stopped))) === 0;
}

/** `will-prevent-unload`: `preventDefault` di sini berarti halaman BOLEH dimuat ulang atau ditutup. */
export function allowUnload(event, { approved, ask, stopped }) {
  if (approved || ask(unsavedDialogOptions(0, "Reload", stopped)) === 0) event.preventDefault();
}
