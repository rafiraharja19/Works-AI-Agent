import { Button } from "@/components/ui/button";
import type { AgentControlState } from "@/lib/api";

/**
 * Banner kendali tab terpisah (34.9d, BT-4, mockup T13): tampil hanya saat sewa API tab aktif ("running") atau dijeda pemilik ("paused").
 * Status datang dari proses main; banner tidak pernah menentukan jeda sendiri.
 */
export function AgentBanner({ state, onStop, onContinue }: { state: AgentControlState; onStop: () => void; onContinue: () => void }) {
  if (state === "idle") return null;
  const paused = state === "paused";
  return (
    <div
      role="status"
      data-browser-agent-banner={state}
      className={`flex shrink-0 items-center gap-2 border-b-[0.5px] border-border px-3 py-1.5 text-footnote ${paused ? "bg-warning-bg text-warning-text" : "bg-accent-soft text-foreground"}`}
    >
      <span aria-hidden="true" className={`size-[7px] shrink-0 rounded-full ${paused ? "bg-warning" : "bg-accent"}`} />
      <span className="min-w-0 flex-1 truncate">{paused ? "Paused: you took over this tab" : "Works is controlling this tab"}</span>
      <Button variant="secondary" size={28} onClick={onStop}>
        Stop
      </Button>
      {paused ? (
        <Button variant="primary" size={28} onClick={onContinue}>
          Continue
        </Button>
      ) : null}
    </div>
  );
}
