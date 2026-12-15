/**
 * Flow control keluaran PTY (34.5): xterm menulis secara asinkron; bila antrean belum diproses melewati HIGH,
 * PTY dijeda di proses utama dan dilanjutkan saat antrean turun ke LOW. Murni, tanpa DOM.
 */
export const FLOW_HIGH = 512 * 1024;
export const FLOW_LOW = 128 * 1024;

export function createFlowControl(setPaused: (paused: boolean) => void, high = FLOW_HIGH, low = FLOW_LOW) {
  let pending = 0;
  let paused = false;
  return {
    /** Catat satu potongan keluaran; kembalikan callback "selesai ditulis" untuk `term.write`. */
    track(length: number): () => void {
      pending += length;
      if (!paused && pending >= high) {
        paused = true;
        setPaused(true);
      }
      return () => {
        pending -= length;
        if (paused && pending <= low) {
          paused = false;
          setPaused(false);
        }
      };
    },
    get pending() {
      return pending;
    },
    get paused() {
      return paused;
    },
  };
}
