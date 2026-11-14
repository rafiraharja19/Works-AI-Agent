import { Navigate, createFileRoute } from "@tanstack/react-router";
import { useSetupStatus } from "@/lib/inbox-api";
import { isSetupSkipped } from "@/lib/setup-flag";
import { LogoLoader } from "@/components/ui/logo-loader";

export const Route = createFileRoute("/")({ component: Home });

/** Halaman awal = chat. Belum ada provider berkunci → wizard sekali jalan; backend tak terjangkau/token ditolak → Settings > Diagnostics. */
function Home() {
  const status = useSetupStatus();
  if (status.isPending) return <LogoLoader className="h-full min-h-screen" />;
  if (status.isError) return <Navigate to="/settings" search={{ section: "diagnostics" }} replace />;
  return status.data.ready || isSetupSkipped() ? <Navigate to="/chat" replace /> : <Navigate to="/setup" replace />;
}
