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

/** Opsi dialog Quit saat masih ada suntingan berkas yang belum disimpan (34.19d). */
export function unsavedDialogOptions(count) {
  return {
    type: "warning",
    title: "Quit Works",
    message: `${count} file${count === 1 ? " has" : "s have"} unsaved changes. Quit without saving?`,
    detail: "To keep the changes, cancel and save the file first.",
    buttons: ["Quit without saving", "Cancel"],
    defaultId: 1,
    cancelId: 1,
  };
}
