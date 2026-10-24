import { Navigate, createFileRoute } from "@tanstack/react-router";
import { useSetupStatus } from "@/lib/inbox-api";
import { isSetupSkipped } from "@/lib/setup-flag";
import { Spinner } from "@/components/ui/spinner";

export const Route = createFileRoute("/")({ component: Home });

/** Halaman awal = chat. Belum ada provider berkunci → wizard sekali jalan; backend tak terjangkau/token ditolak → Settings > Diagnostics. */
function Home() {
  const status = useSetupStatus();
  if (status.isPending) return <Spinner className="p-6" />;
  if (status.isError) return <Navigate to="/settings" search={{ section: "diagnostics" }} replace />;
  return status.data.ready || isSetupSkipped() ? <Navigate to="/chat" replace /> : <Navigate to="/setup" replace />;
}
