import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ApiError, apiUrl, saveConnection } from "@/lib/api";
import { ArrowLeft, Smartphone } from "lucide-react";
import { AppToolbar } from "@/components/app-toolbar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export const Route = createFileRoute("/pair")({
  validateSearch: (search: Record<string, unknown>): { code?: string } => ({ code: typeof search.code === "string" ? search.code : undefined }),
  component: PairPage,
});

function deviceName(): string {
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const match = /(iPhone|iPad|Android|Windows|Macintosh|Linux)/.exec(agent);
  return match ? `${match[1]} browser` : "Browser";
}

/** Halaman yang dibuka dari QR di HP: menukar kode sekali pakai dengan token perangkat lalu membuka chat. */
function PairPage() {
  const { code } = Route.useSearch();
  const navigate = useNavigate();
  const [state, setState] = useState<"working" | "failed" | "missing">(code ? "working" : "missing");
  const started = useRef(false);

  useEffect(() => {
    if (!code || started.current) return; // kode sekali pakai: jangan ditukar dua kali (StrictMode)
    started.current = true;
    (async () => {
      try {
        const response = await fetch(apiUrl("/api/remote/pair"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, name: deviceName() }) });
        if (!response.ok) throw new ApiError("http", "Pairing failed", response.status);
        const data = (await response.json()) as { token: string };
        saveConnection({ apiBase: window.location.origin, token: data.token });
        void navigate({ to: "/chat", replace: true });
      } catch {
        setState("failed");
      }
    })();
  }, [code, navigate]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
    <AppToolbar title="Pair this device" />
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-3 px-4 py-10 text-center">
      {state === "working" ? <p className="text-muted-foreground">Connecting…</p> : null}
      {state === "missing" ? (
        <>
        <h3 className="text-headline font-semibold text-foreground">Pair this device</h3>
        <EmptyState
          icon={Smartphone}
          action={
            <Button size="sm" variant="secondary" onClick={() => void navigate({ to: "/chat" })}>
              <ArrowLeft aria-hidden="true" /> Back
            </Button>
          }
        >
          Nothing to pair yet. Open <b className="font-medium text-foreground">Settings › Remote</b> on your computer, then scan the QR code or open the pairing link.
        </EmptyState>
        </>
      ) : null}
      {state === "failed" ? <p role="alert" className="text-destructive-text">This code was not accepted. It may have expired or been used. Create a new one on your computer and try again.</p> : null}
    </div>
    </div>
  );
}
