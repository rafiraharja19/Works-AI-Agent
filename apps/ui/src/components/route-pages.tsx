import { Link, type ErrorComponentProps } from "@tanstack/react-router";
import { Compass, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

/** Rute tak dikenal (14b.12d, K4): ikon, satu kalimat, satu aksi. Dipakai root; tampil di dalam shell. */
export function NotFoundPage() {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center bg-background text-foreground">
      <EmptyState icon={Compass} title="Page not found" action={<Button variant="primary" asChild><Link to="/chat">Go to Chat</Link></Button>}>
        There is nothing at this address.
      </EmptyState>
    </div>
  );
}

/** `errorComponent` per route: galat render satu halaman tidak menjatuhkan shell (sidebar tetap hidup). */
export function RouteError({ error }: ErrorComponentProps) {
  console.error("Route error", error);
  return (
    <div role="alert" className="flex min-h-0 flex-1 items-center justify-center bg-background text-foreground">
      <EmptyState icon={TriangleAlert} title="Something went wrong" action={<Button variant="secondary" onClick={() => window.location.reload()}>Reload Works</Button>}>
        This page could not be shown. Your conversations are safe.
      </EmptyState>
    </div>
  );
}
