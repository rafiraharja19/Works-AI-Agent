/** Persetujuan sebelum membersihkan (ST-4) dan hasil per butir sesudahnya (36.12d). */
import { useState } from "react";
import { Badge, Checkbox } from "@/components/kit";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { lossClass, sectionsOf, sizeText, totalSize, type CleanItem, type CleanView, type Picked } from "@/lib/storage";

export type Plan = ReturnType<typeof sectionsOf>;

const sizeOf = (items: Picked[]) => sizeText(totalSize(items.map((item) => item.node)));
const countOf = (count: number) => `${count} item${count === 1 ? "" : "s"}`;

function Group({ title, items, permanent }: { title: string; items: Picked[]; permanent: Picked[] }) {
  if (!items.length) return null;
  const safe = items.filter((item) => !item.node.loses);
  const lose = items.filter((item) => item.node.loses);
  return (
    <section className="flex flex-col gap-1">
      <h3 className="font-semibold text-foreground">
        {title}: {countOf(items.length)}, {sizeOf(items)}
      </h3>
      {safe.length ? <p>{countOf(safe.length)} you lose nothing with. Works makes them again if needed.</p> : null}
      <ul className="flex flex-col gap-1.5">
        {lose.map((item) => (
          <li key={item.node.id} className="[content-visibility:auto]">
            <span className="font-medium text-foreground">{item.node.name}</span>
            {item.parents.length ? <span> in {item.parents[item.parents.length - 1]}</span> : null}
            <span className="block">
              <span className={lossClass(permanent.includes(item))}>{item.node.loses}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** `plan` diambil saat dialog dibuka: yang disetujui persis yang dikirim. Fokus awal di Cancel (bawaan AlertDialog). */
export function CleanDialog({ plan, onClose, onConfirm }: { plan: Plan | null; onClose: () => void; onConfirm: (ids: string[], acceptLoss: string[]) => void }) {
  const [agreed, setAgreed] = useState(false);
  const close = () => {
    setAgreed(false);
    onClose();
  };
  const permanent = plan?.permanent ?? [];
  return (
    <AlertDialog open={!!plan} onOpenChange={(open) => (open ? undefined : close())}>
      {plan ? (
        <AlertDialogContent size="md">
          <AlertDialogHeader>
            <AlertDialogTitle>Clean {sizeOf(plan.items)}?</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="flex max-h-[55vh] flex-col gap-3 overflow-y-auto px-4 py-3 text-callout text-muted-foreground">
            <AlertDialogDescription>Check what happens to each item before you clean.</AlertDialogDescription>
            <Group title="Deleted right away" items={plan.deleted} permanent={permanent} />
            <Group title="Moved to the Recycle Bin" items={plan.recycled} permanent={permanent} />
            {permanent.length ? <Checkbox checked={agreed} onChange={setAgreed} label={<span className="text-foreground">I understand that unsaved work is lost for good</span>} /> : null}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={permanent.length ? "destructive" : "primary"}
              disabled={permanent.length > 0 && !agreed}
              onClick={() => {
                setAgreed(false);
                onConfirm(
                  plan.items.map((item) => item.node.id),
                  plan.items.filter((item) => item.node.loses).map((item) => item.node.id),
                );
              }}
            >
              Clean
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      ) : null}
    </AlertDialog>
  );
}

const OUTCOME = { failed: { label: "Failed", tone: "bad" }, skipped: { label: "Skipped", tone: "warn" }, cleaned: { label: "Cleaned", tone: "good" } } as const;
const ORDER: CleanItem["outcome"][] = ["failed", "skipped", "cleaned"];

export function CleanResult({ clean, before, stale, onScan }: { clean: CleanView; before: number; stale: boolean; onScan: () => void }) {
  const [all, setAll] = useState(false);
  const result = clean.result;
  if (!result) return null;
  const items = [...result.items].sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome));
  const count = (outcome: CleanItem["outcome"]) => items.filter((item) => item.outcome === outcome).length;
  const after = Math.max(0, before - result.freed_bytes - result.recycled_bytes);
  return (
    <section aria-label="Last cleanup" className="rounded-card border border-border bg-grouped-card px-5 py-3 text-callout">
      <div role="status" className="flex flex-col gap-0.5">
        <p className="font-semibold">{clean.state === "cancelled" ? "Cleanup stopped." : clean.state === "error" ? "Cleanup stopped because something went wrong." : "Cleanup finished."}</p>
        <p>
          {sizeText(result.freed_bytes)} freed on this PC. {sizeText(result.recycled_bytes)} moved to the Recycle Bin.
        </p>
        <p className="text-footnote text-muted-foreground">
          {count("cleaned")} cleaned · {count("skipped")} skipped · {count("failed")} failed.
          {/* Sesudah dipindai ulang, `before` adalah ukuran baru: selisihnya tidak lagi bermakna. */}
          {stale ? ` Used by Works: ${sizeText(before)} before, about ${sizeText(after)} now.` : ""}
        </p>
      </div>
      <ul className="mt-2">
        {(all ? items : items.slice(0, 5)).map((item) => (
          <li key={item.id} className="flex items-start gap-2 border-t border-border py-1.5 [content-visibility:auto]">
            <span className="min-w-0 flex-1">
              <span className="block truncate" title={item.name}>{item.name}</span>
              {item.reason ? <span className="block text-footnote text-muted-foreground">{item.reason}</span> : null}
            </span>
            <Badge tone={OUTCOME[item.outcome].tone}>{OUTCOME[item.outcome].label}</Badge>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2 pt-2">
        {items.length > 5 ? (
          <Button variant="secondary" size={24} onClick={() => setAll(!all)}>
            {all ? "Show less" : `Show all ${items.length}`}
          </Button>
        ) : null}
        {stale ? (
          <>
            <span className="min-w-0 flex-1 text-footnote text-muted-foreground">The list below is from before this cleanup.</span>
            <Button variant="secondary" size={24} onClick={onScan}>
              Scan again
            </Button>
          </>
        ) : null}
      </div>
    </section>
  );
}
