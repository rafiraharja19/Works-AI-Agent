import { Button } from "@/components/ui/button";
import { useStartableRuntime } from "@/lib/use-local-runtime";

/** Tombol secondary di bawah galat "nothing is answering" (25.2); tidak tampil bila programnya tidak terpasang atau servernya sudah hidup. */
export function StartLocalButton({ presetId, onStarted }: { presetId: string; onStarted: () => void }) {
  const { runtime, label, busy, message, start } = useStartableRuntime({ enabled: true, presetId });
  if (!runtime) return null;
  return (
    <div className="mt-2">
      <Button
        size={24}
        variant="secondary"
        disabled={busy}
        onClick={() => {
          void start().then((started) => {
            if (started) onStarted();
          });
        }}
      >
        {busy ? "Starting…" : label}
      </Button>
      {message ? (
        <p role="alert" className="mt-2 text-callout text-destructive-text">
          {message}
        </p>
      ) : null}
    </div>
  );
}
