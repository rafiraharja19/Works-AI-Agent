/** Potongan bersama Settings › Teams & bots (35.7): simpan dengan galat di tempat, draf yang tak hilang saat ditolak, editor daftar. */

import { useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { Checkbox, Row } from "@/components/kit";
import { paneInput, paneTextarea, PaneBlock, PaneNote } from "@/components/settings/pane-form";
import { Button } from "@/components/ui/button";
import { BOT_TEAMS_QUERY_KEY, extractBotApiError } from "@/lib/bot-teams-api";
import { confirmAction } from "@/lib/confirm";
import { cn } from "@/lib/utils";

/** Galat disimpan per `key` agar tampil di dekat nilainya. Tidak ada toast sukses: nilai dari server adalah buktinya. */
export function useSaver() {
  const client = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save(key: string, action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setErrors((current) => ({ ...current, [key]: "" }));
    try {
      await action();
      await Promise.all(
        [BOT_TEAMS_QUERY_KEY, ["bot-team"], ["bots"], ["bot-detail"]].map((queryKey) => client.invalidateQueries({ queryKey })),
      );
      return true;
    } catch (error) {
      setErrors((current) => ({ ...current, [key]: extractBotApiError(error, "Could not save. Try again.") }));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const fail = (key: string, message: string) => setErrors((current) => ({ ...current, [key]: message }));
  return { busy, errors, save, fail };
}

export function SaveError({ message }: { message?: string }) {
  return message ? (
    <PaneNote role="alert" className="text-destructive-text">
      {message}
    </PaneNote>
  ) : null;
}

/** Simpan saat blur (dan Enter untuk satu baris). Bila `onCommit` mengembalikan false, ketikan tetap ada. */
export function DraftText({
  id,
  value,
  onCommit,
  multiline,
  className,
  ...rest
}: {
  id?: string;
  value: string;
  onCommit: (next: string) => Promise<boolean>;
  multiline?: boolean;
  className?: string;
  placeholder?: string;
  inputMode?: "decimal";
  type?: "time";
  "aria-label"?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  // Blur dan pindah halaman bisa bersamaan: satu nilai dikirim sekali.
  const sending = useRef<{ text: string; done: Promise<boolean> } | null>(null);

  async function commit(): Promise<boolean> {
    if (draft === null) return true;
    const submitted = draft;
    if (sending.current?.text !== submitted) {
      const done = submitted === value ? Promise.resolve(true) : onCommit(submitted);
      sending.current = { text: submitted, done: done.finally(() => (sending.current = null)) };
    }
    const saved = await sending.current.done;
    if (saved) setDraft((current) => (current === submitted ? null : current));
    return saved;
  }

  // N-9: pindah halaman (juga lewat Esc atau tombol mouse) menyimpan dulu; yang ditolak ditanyakan, tidak hilang diam-diam.
  useUnsavedPrompt(draft !== null, commit);

  const shared = {
    ...rest,
    id,
    value: draft ?? value,
    onBlur: () => void commit(),
  };
  return multiline ? (
    <textarea {...shared} className={cn(paneTextarea, className)} onChange={(event) => setDraft(event.target.value)} />
  ) : (
    <input
      {...shared}
      className={cn(paneInput, className)}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") void commit();
      }}
    />
  );
}

/** Tanya sebelum pindah halaman selagi `unsaved`; `save` yang berhasil melewati pertanyaan. */
function useUnsavedPrompt(unsaved: boolean, save?: () => Promise<boolean>) {
  useBlocker({
    disabled: !unsaved,
    enableBeforeUnload: false,
    shouldBlockFn: async ({ current, next }) => {
      if (JSON.stringify([current.pathname, current.search]) === JSON.stringify([next.pathname, next.search]) || (await save?.())) return false;
      return !(await confirmAction("A value on this page has not been saved.", { title: "Discard unsaved changes?", confirmLabel: "Discard", destructive: true }));
    },
  });
}

/** Daftar izin (centang) atau folder (satu path per baris). Editor tetap terbuka dengan pilihan utuh bila server menolak. */
export function ListSetting({
  label,
  description,
  mode = "check",
  selected,
  options = [],
  ignored = [],
  busy,
  error,
  reset,
  icon,
  onSave,
}: {
  label: string;
  description: ReactNode;
  mode?: "check" | "lines";
  selected: string[];
  options?: string[];
  ignored?: string[];
  busy: boolean;
  error?: string;
  reset?: ReactNode;
  /** Logo di kiri nama pilihan (ui-design butir 6), mis. server MCP. */
  icon?: (name: string) => ReactNode;
  onSave: (next: string[]) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[] | null>(null);
  const open = mode === "lines" ? draft !== null : checked !== null;
  const close = () => {
    setDraft(null);
    setChecked(null);
  };
  const all = [...new Set([...options, ...selected])].sort();

  const next = mode === "lines" ? (draft ?? "").split("\n").map((line) => line.trim()).filter(Boolean) : (checked ?? []);
  // Urutan folder berarti; urutan centang tidak.
  const key = (list: string[]) => JSON.stringify(mode === "lines" ? list : [...list].sort());
  useUnsavedPrompt(open && key(next) !== key(selected));

  async function submit() {
    if (await onSave(next)) close();
  }

  return (
    <>
      <Row label={label} description={description}>
        {reset}
        <Button
          size={24} variant="secondary"
          aria-label={`Edit ${label.toLowerCase()}`}
          aria-expanded={open}
          onClick={() => {
            if (open) close();
            else if (mode === "lines") setDraft(selected.join("\n"));
            else setChecked(selected);
          }}
        >
          {open ? "Cancel" : "Edit"}
        </Button>
      </Row>
      {ignored.length > 0 ? <PaneNote>Not applied (outside global settings): {ignored.join(", ")}</PaneNote> : null}
      {open ? (
        <PaneBlock>
          {mode === "lines" ? (
            <textarea
              aria-label={`${label}, one path per line`}
              className={cn(paneTextarea, "font-mono")}
              value={draft ?? ""}
              onChange={(event) => setDraft(event.target.value)}
            />
          ) : all.length === 0 ? (
            <p className="text-footnote text-muted-foreground">Nothing is available in global settings.</p>
          ) : (
            <div role="group" aria-label={label} className="grid max-h-60 gap-1 overflow-y-auto sm:grid-cols-2">
              {all.map((name) => (
                <Checkbox
                  key={name}
                  label={
                    <span className="flex min-w-0 items-center gap-1.5 break-all">
                      {icon?.(name)}
                      {name}
                    </span>
                  }
                  checked={checked?.includes(name) ?? false}
                  onChange={(on) => setChecked((current) => (on ? [...(current ?? []), name] : (current ?? []).filter((item) => item !== name)))}
                />
              ))}
            </div>
          )}
          <div className="mt-2 flex justify-end">
            <Button size={24} variant="secondary" disabled={busy} onClick={() => void submit()}>
              Save {label.toLowerCase()}
            </Button>
          </div>
        </PaneBlock>
      ) : null}
      <SaveError message={error} />
    </>
  );
}
