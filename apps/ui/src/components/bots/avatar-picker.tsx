import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { AVATAR_TEMPLATES, BotAvatar, findTemplate, TemplateImage, type AvatarFields } from "@/components/bots/bot-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FilePickButton } from "@/components/ui/file-pick-button";
import { UnstyledButton } from "@/components/ui/unstyled";
import {
  AVATAR_ERRORS,
  AVATAR_SIZE,
  AvatarFileError,
  STILL_MAX_BYTES,
  canvasToWebp,
  cropRect,
  hasTransparency,
  loadImage,
  makePoster,
  sniffAvatar,
} from "@/lib/avatar-file";
import { ApiError } from "@/lib/api";
import { botTeamsApi } from "@/lib/bot-teams-api";
import { cn } from "@/lib/utils";

export const INITIALS_AVATAR: AvatarFields = {
  avatar_kind: "initials",
  avatar_ref: null,
  avatar_poster_ref: null,
  avatar_mime: null,
  avatar_meta: {},
};

const tileClass =
  "flex flex-col items-center gap-1.5 rounded-control border-[0.5px] p-2 text-footnote text-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2";

function errorText(error: unknown): string {
  if (error instanceof AvatarFileError) return error.message;
  if (error instanceof ApiError && error.code && AVATAR_ERRORS[error.code]) return AVATAR_ERRORS[error.code]!;
  if (error instanceof ApiError && error.message) return error.message;
  return "Could not upload the photo. Try again.";
}

function CropStage({ image, canvasRef }: { image: ImageBitmap; canvasRef: React.RefObject<HTMLCanvasElement | null> }) {
  const [view, setView] = useState({ zoom: 1, cx: image.width / 2, cy: image.height / 2 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    const { sx, sy, side } = cropRect(image.width, image.height, view.zoom, view.cx, view.cy);
    context.clearRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    context.drawImage(image, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  }, [image, view, canvasRef]);

  /** `dx`/`dy` dalam pecahan lebar bingkai; menggeser gambar ke kanan = pusat potong ke kiri. */
  const move = (dx: number, dy: number) =>
    setView((current) => {
      const { side } = cropRect(image.width, image.height, current.zoom, current.cx, current.cy);
      const next = cropRect(image.width, image.height, current.zoom, current.cx - dx * side, current.cy - dy * side);
      return { zoom: current.zoom, cx: next.cx, cy: next.cy };
    });
  const zoomTo = (value: number) => setView((current) => ({ ...current, zoom: Math.min(Math.max(value, 1), 4) }));

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const last = dragRef.current;
    if (!last) return;
    const width = event.currentTarget.getBoundingClientRect().width;
    move((event.clientX - last.x) / width, (event.clientY - last.y) / width);
    dragRef.current = { x: event.clientX, y: event.clientY };
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[event.key];
    if (!step) return;
    event.preventDefault();
    move(step[0]!, step[1]!);
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative size-72 max-w-full overflow-hidden rounded-control bg-surface-2">
        <canvas
          ref={canvasRef}
          width={AVATAR_SIZE}
          height={AVATAR_SIZE}
          tabIndex={0}
          role="img"
          aria-label="Crop area. Use the arrow keys to move the photo."
          data-avatar-crop=""
          className="size-full cursor-move touch-none"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            dragRef.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerMove={onPointerMove}
          onPointerUp={() => (dragRef.current = null)}
          onPointerCancel={() => (dragRef.current = null)}
          onWheel={(event) => zoomTo(view.zoom - event.deltaY / 500)}
          onKeyDown={onKeyDown}
        />
        <svg viewBox="0 0 100 100" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full">
          <path fillRule="evenodd" d="M0 0H100V100H0ZM50 0a50 50 0 1 0 0.01 0Z" className="fill-background opacity-70" />
        </svg>
      </div>
      <label className="flex w-72 max-w-full items-center gap-2 text-footnote text-muted-foreground">
        Zoom
        <input
          type="range"
          min={1}
          max={4}
          step={0.05}
          value={view.zoom}
          onChange={(event) => zoomTo(Number(event.target.value))}
          className="flex-1 accent-primary"
        />
      </label>
    </div>
  );
}

export type AvatarPickerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  botName: string;
  value: AvatarFields;
  onSelect: (value: AvatarFields) => void;
};

/** Dialog "Choose photo" (mockup Layar 7): templat, unggah, potong, atau kembali ke inisial. */
export function AvatarPicker({ open, onOpenChange, botName, value, onSelect }: AvatarPickerProps) {
  const [draft, setDraft] = useState(value);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 40 animasi sekaligus membebani CPU: di sini hanya ubin yang ditunjuk, difokuskan, atau terpilih yang bergerak.
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessionRef = useRef(0);

  useEffect(() => {
    sessionRef.current += 1; // hasil unggah dari sesi dialog sebelumnya diabaikan
    if (!open) return;
    setDraft(value);
    setImage(null);
    setBusy(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat dibuka
  }, [open]);

  const run = async (work: (isCurrent: () => boolean) => Promise<void>) => {
    const session = sessionRef.current;
    const isCurrent = () => sessionRef.current === session;
    setBusy(true);
    setError(null);
    try {
      await work(isCurrent);
    } catch (err) {
      if (isCurrent()) setError(errorText(err));
    } finally {
      if (isCurrent()) setBusy(false);
    }
  };

  const onFile = (file: File) =>
    run(async (isCurrent) => {
      const type = sniffAvatar(new Uint8Array(await file.slice(0, 32).arrayBuffer()));
      if (!type) throw new AvatarFileError("avatar_unsupported");
      if (!type.moving) {
        if (file.size > STILL_MAX_BYTES) {
          setError("This photo is larger than 20 MB.");
          return;
        }
        const bitmap = await loadImage(file);
        if (isCurrent()) setImage(bitmap);
        return;
      }
      const poster = await makePoster(file, type);
      const uploaded = await botTeamsApi.uploadAvatar(file, poster);
      if (isCurrent()) setDraft(uploaded);
    });

  const saveCrop = () =>
    run(async (isCurrent) => {
      const canvas = canvasRef.current!;
      const cutout = hasTransparency(canvas);
      const uploaded = await botTeamsApi.uploadAvatar(await canvasToWebp(canvas));
      if (!isCurrent()) return;
      onSelect(cutout ? { ...uploaded, avatar_meta: { ...uploaded.avatar_meta, cutout: true } } : uploaded);
      onOpenChange(false);
    });

  const uploaded = draft.avatar_kind === "image" || draft.avatar_kind === "animation";

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent size={image ? "sm" : "md"} data-avatar-picker="">
        <DialogHeader>
          <DialogTitle>{image ? "Crop photo" : `Choose photo · ${botName}`}</DialogTitle>
          <DialogDescription>
            {image
              ? "Drag to move, scroll to zoom. Photos show as a circle; images with a transparent background keep their shape."
              : "Pick a template or upload your own photo."}
          </DialogDescription>
        </DialogHeader>

        {image ? (
          <CropStage image={image} canvasRef={canvasRef} />
        ) : (
          <>
            <div role="group" aria-label="Photo templates" className="grid max-h-[min(392px,40vh)] grid-cols-3 gap-2 overflow-y-auto p-0.5 sm:grid-cols-5">
              {AVATAR_TEMPLATES.map((template) => {
                const active = draft.avatar_kind === "preset" && findTemplate(draft.avatar_ref)?.id === template.id;
                return (
                  <UnstyledButton
                    key={template.id}
                    type="button"
                    aria-pressed={active}
                    data-avatar-template={template.id}
                    onPointerEnter={() => setHovered(template.id)}
                    onPointerLeave={() => setHovered(null)}
                    onFocus={() => setFocused(template.id)}
                    onBlur={() => setFocused(null)}
                    onClick={() =>
                      setDraft({ ...INITIALS_AVATAR, avatar_kind: "preset", avatar_ref: template.id })
                    }
                    className={cn(tileClass, active ? "border-primary bg-selected" : "border-border")}
                  >
                    <TemplateImage
                      template={template}
                      large
                      play={active || hovered === template.id || focused === template.id}
                      className="size-14 object-contain"
                    />
                    {template.label}
                  </UnstyledButton>
                );
              })}
            </div>
            <div className="flex items-center gap-3" data-avatar-upload="">
              {uploaded ? (
                <span data-avatar-uploaded="" className="flex shrink-0 rounded-control border border-primary bg-surface-2 p-1">
                  <BotAvatar avatar={draft} fallback={null} size="size-14" shape="rounded-full" large />
                </span>
              ) : null}
              <FilePickButton
                label={busy ? "Uploading…" : "Upload photo"}
                disabled={busy}
                accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
                onPick={(file) => {
                  if (file) void onFile(file);
                }}
              />
            </div>
            <p className="text-footnote text-muted-foreground">
              Still photos: PNG, JPG or WebP, saved as 512×512 WebP without location data. Moving photos: GIF, animated
              WebP, MP4 or WebM, up to 5 seconds and 2 MB, no sound; the first frame is kept for Reduce motion. SVG is not
              accepted.
            </p>
          </>
        )}

        {error ? (
          <p
            role="alert"
            data-avatar-error=""
            className="rounded-control bg-status-danger-bg px-3 py-2 text-footnote text-status-danger-text"
          >
            {error}
          </p>
        ) : null}

        <DialogFooter>
          {image ? (
            <Button type="button" variant="secondary" disabled={busy} onClick={() => setImage(null)}>
              Back
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="plain"
                disabled={busy}
                onClick={() => {
                  onSelect(INITIALS_AVATAR);
                  onOpenChange(false);
                }}
              >
                Use initials
              </Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="primary"
            loading={image !== null && busy}
            disabled={!image && (busy || draft.avatar_kind === "initials")}
            onClick={() => {
              if (image) return void saveCrop();
              onSelect(draft);
              onOpenChange(false);
            }}
          >
            {image ? "Save" : "Use photo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
