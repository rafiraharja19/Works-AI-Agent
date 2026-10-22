import { Link } from "@tanstack/react-router";
import { useSetupStatus } from "@/lib/inbox-api";

/** Di atas chat: pengingat bila belum ada provider berkunci (tanpa ini pengguna baru tahu setelah kirim pesan gagal). */
export function SetupBanner() {
  const status = useSetupStatus();
  if (!status.data || status.data.ready) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm">
      <span className="min-w-0 flex-1">Works is not connected to an AI provider yet, so it cannot answer.</span>
      <Link to="/setup" className="inline-flex min-h-9 items-center rounded-[4px] border border-border bg-background px-3 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        Finish setup
      </Link>
    </div>
  );
}
