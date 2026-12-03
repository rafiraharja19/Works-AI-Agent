import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { inputClass } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { apiJson, ApiError } from "@/lib/api";
import { answerErrorStale, answerErrorText } from "@/lib/chat/answer-retry";
import type { AskUserQuestionItem } from "@/lib/chat-sse";
import { cn } from "@/lib/utils";

/** Tautan dari model, jadi tidak tepercaya: hanya https tanpa kredensial, dan host selalu ditampilkan utuh (K2). */
function keyLink(url: string | undefined): { href: string; host: string } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || !parsed.hostname) return null;
    return { href: parsed.href, host: parsed.hostname };
  } catch {
    return null;
  }
}

/** Teks tetap per kode: pesan server tidak pernah ditampilkan, supaya nilai yang diketik tidak mungkin terpantul. */
const SAVE_ERRORS: Record<string, string> = {
  invalid_secret_value: "That value can't be saved. Check it and try again.",
};
const STALE_SAVE = new Set(["secret_request_not_found", "secret_request_closed"]);

/**
 * Kartu `request_secret` (26.5, mockup tab A2). Nilai hanya hidup di input tak terkontrol: tidak masuk state React, store chat,
 * jawaban kartu, atau penyimpanan, dan input dikosongkan begitu dikirim atau dibatalkan. Yang dikirim ke model hanya label opsi.
 */
export function SecretCard({
  pendingId,
  question,
  disabled = false,
  failed = false,
  failedCode,
  retryLabel,
  autoFocus = false,
  className,
  onResolve,
  onClose,
}: {
  pendingId: string;
  question: AskUserQuestionItem;
  disabled?: boolean;
  /** Jawaban kartu gagal terkirim (nilai, bila Save, sudah tersimpan): tawarkan Retry tanpa meminta nilai lagi. */
  failed?: boolean;
  failedCode?: string;
  retryLabel?: string;
  autoFocus?: boolean;
  className?: string;
  /** Lanjutkan giliran dengan label opsi; `false` atau lemparan = belum terkirim. */
  onResolve: (label: string) => Promise<boolean>;
  onClose?: () => void;
}) {
  const name = question.target ?? "secret";
  const service = question.summary ?? "this service";
  const store = question.options.find((option) => option.id === "save_secret" || option.id === "replace_secret");
  const saveLabel = store?.label ?? "Save";
  const cancelLabel = question.options.find((option) => option.id === "cancel")?.label ?? "Cancel";
  const link = keyLink(question.url);

  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLFormElement>(null);
  const [filled, setFilled] = useState(false);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(store?.id === "replace_secret");
  const [error, setError] = useState<{ text: string; stale: boolean } | null>(null);
  const [unsent, setUnsent] = useState<string | null>(failed ? (retryLabel ?? cancelLabel) : null);
  const titleId = useId();
  const hintId = useId();
  const locked = disabled || busy;

  useEffect(() => {
    if (!autoFocus) return;
    rootRef.current?.scrollIntoView?.({ block: "nearest" }); // jsdom tidak punya scrollIntoView
    const composer = document.querySelector<HTMLElement>("[data-composer-input]");
    if (!(document.activeElement === composer && composer?.textContent?.trim())) inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const wipe = () => {
    if (inputRef.current) inputRef.current.value = "";
    setFilled(false);
    setShown(false);
  };

  const resolve = async (label: string) => {
    setBusy(true);
    setUnsent(null);
    const sent = await onResolve(label).catch(() => false);
    if (!sent) setUnsent(label);
    setBusy(false);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const value = inputRef.current?.value ?? "";
    if (locked || !value.trim()) return;
    wipe();
    setBusy(true);
    setError(null);
    try {
      await apiJson(`/api/secrets/requests/${encodeURIComponent(pendingId)}`, { method: "POST", json: { value, overwrite: replace } });
    } catch (caught) {
      const code = caught instanceof ApiError ? (caught.code ?? "") : "";
      if (code === "secret_exists") setReplace(true);
      else if (STALE_SAVE.has(code)) setError({ text: "This request is no longer valid.", stale: true });
      else setError({ text: SAVE_ERRORS[code] ?? "Couldn't save the secret. Try again.", stale: false });
      setBusy(false);
      return;
    }
    await resolve(saveLabel);
  };

  const cancel = () => {
    wipe();
    setError(null);
    void resolve(cancelLabel);
  };

  const stale = error?.stale || (unsent !== null && answerErrorStale(failedCode));

  return (
    <form ref={rootRef} onSubmit={save} aria-labelledby={titleId} data-secret-card="" className={cn("mb-2 mt-1 flex flex-col gap-2.5 rounded-xl border-hairline bg-card px-4 py-3.5", className)}>
      <div>
        <h4 id={titleId} className="text-body font-medium text-foreground">Works needs an API key</h4>
        <p className="mt-0.5 break-words text-callout text-muted-foreground">
          For {service}.{question.reason ? ` ${question.reason}` : ""}
        </p>
        {link ? (
          <p className="mt-0.5 break-all text-callout">
            <a href={link.href} target="_blank" rel="noopener noreferrer" className="text-accent-link hover:underline">
              Get a key at {link.host}
            </a>
          </p>
        ) : null}
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2 text-footnote text-muted-foreground">
        Saved as <span className="min-w-0 break-all font-mono text-foreground">{name}</span>
      </p>
      {unsent !== null ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-body text-destructive-text">
          <span>{answerErrorText(failedCode)}</span>
          {stale ? null : (
            <Button variant="secondary" size="sm" data-hit disabled={locked} onClick={() => void resolve(unsent)}>
              Retry
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type={shown ? "text" : "password"}
              aria-label={`${service} API key`}
              aria-describedby={hintId}
              autoComplete="off"
              spellCheck={false}
              disabled={locked || stale}
              onChange={(event) => setFilled(Boolean(event.target.value.trim()))}
              className={cn(inputClass, "font-mono")}
            />
            <Button variant="secondary" size="sm" data-hit aria-pressed={shown} aria-label={shown ? "Hide key" : "Show key"} disabled={locked || stale} onClick={() => setShown((v) => !v)}>
              {shown ? "Hide" : "Show"}
            </Button>
          </div>
          <p id={hintId} className="text-footnote text-muted-foreground">
            Works stores it encrypted on this computer. The model never sees the value.
          </p>
          {replace ? <p className="break-words text-footnote text-destructive-text">{name} already has a value. Saving replaces it.</p> : null}
          {error ? <p role="alert" className="text-body text-destructive-text">{error.text}</p> : null}
        </>
      )}
      {busy ? <p role="status" className="sr-only">Saving…</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        {stale ? (
          onClose ? <Button variant="secondary" size="sm" data-hit onClick={onClose}>Dismiss</Button> : null
        ) : unsent === null ? (
          <>
            <Button variant="secondary" size="sm" data-hit disabled={locked} onClick={cancel}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              data-hit
              disabled={locked || !filled}
              className={replace ? "border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90" : "border-foreground bg-foreground text-background hover:bg-foreground/90 active:bg-foreground/80"}
            >
              {replace ? "Replace" : "Save"}
            </Button>
          </>
        ) : null}
      </div>
    </form>
  );
}
