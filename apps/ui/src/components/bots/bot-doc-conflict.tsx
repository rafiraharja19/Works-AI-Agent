/** Dialog konflik Soul/Memory (35.6b, K6). Cancel tidak membuang draf; pilihan lain dicatat di History oleh server. */

import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export function BotDocConflict({
  title,
  saved,
  theirsTitle,
  theirs,
  mine,
  busy,
  onCancel,
  onResolve,
}: {
  title: string;
  saved: string;
  theirsTitle: string;
  theirs: string;
  mine: string;
  busy: boolean;
  onCancel: () => void;
  onResolve: (choice: "theirs" | "mine") => void;
}) {
  return (
    <AlertDialog open onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent size="lg">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>A newer version was saved {saved}. Choose which one to keep. The other stays in History.</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid min-h-0 gap-3 px-4 sm:grid-cols-2">
          <Version title={theirsTitle} text={theirs} other={mine} />
          <Version title="Mine · not saved yet" text={mine} other={theirs} />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="secondary" disabled={busy} onClick={() => onResolve("theirs")}>
            Use theirs
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => onResolve("mine")}>
            Keep mine
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Isi sebagai teks biasa; baris yang tidak ada di sisi lain disorot. */
function Version({ title, text, other }: { title: string; text: string; other: string }) {
  const known = new Set(other.split("\n"));
  return (
    <section aria-label={title} className="min-w-0">
      <h3 className="mb-1 text-footnote font-medium">{title}</h3>
      <div className="max-h-52 overflow-y-auto rounded-md border-hairline bg-background p-2 text-footnote break-words whitespace-pre-wrap">
        {text.split("\n").map((line, index) => (
          <div key={index} className={known.has(line) ? undefined : "rounded-sm bg-primary/10"}>
            {line || " "}
          </div>
        ))}
      </div>
    </section>
  );
}
