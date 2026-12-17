import { ArrowUpRight, MapPin, Pencil, Square, Type, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { MAX_PIN_NOTE, MAX_PINS, pinsFromOps } from "@/lib/image-pins";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";

export type DrawTool = "pen" | "arrow" | "box" | "text" | "pin";
type Point = { x: number; y: number };
export type DrawOp = { tool: "pen"; points: Point[] } | { tool: "arrow" | "box"; from: Point; to: Point } | { tool: "text" | "pin"; at: Point; text: string };

const TOOLS: { id: DrawTool; label: string; Icon: typeof Pencil }[] = [
  { id: "pen", label: "Pen", Icon: Pencil },
  { id: "arrow", label: "Arrow", Icon: ArrowUpRight },
  { id: "box", label: "Box", Icon: Square },
  { id: "text", label: "Text", Icon: Type },
  { id: "pin", label: "Pin", Icon: MapPin },
];
export const MAX_DRAW_TEXT = 120;
// Warna coretan ada di gambar yang dikirim (bukan UI), jadi tetap merah kontras tinggi di tema terang maupun gelap.
const INK = "#ff3b30";
const PIN_RADIUS = 13;

function paint(ctx: CanvasRenderingContext2D, ops: DrawOp[], scale: number) {
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 3 * scale;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  let pinNo = 0;
  for (const op of ops) {
    ctx.beginPath();
    if (op.tool === "pen") {
      op.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      if (op.points.length === 1) ctx.lineTo(op.points[0].x + 0.1, op.points[0].y);
      ctx.stroke();
    } else if (op.tool === "box") {
      ctx.strokeRect(op.from.x, op.from.y, op.to.x - op.from.x, op.to.y - op.from.y);
    } else if (op.tool === "arrow") {
      const angle = Math.atan2(op.to.y - op.from.y, op.to.x - op.from.x);
      const head = 14 * scale;
      ctx.moveTo(op.from.x, op.from.y);
      ctx.lineTo(op.to.x, op.to.y);
      ctx.moveTo(op.to.x, op.to.y);
      ctx.lineTo(op.to.x - head * Math.cos(angle - Math.PI / 6), op.to.y - head * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(op.to.x, op.to.y);
      ctx.lineTo(op.to.x - head * Math.cos(angle + Math.PI / 6), op.to.y - head * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    } else if (op.tool === "pin") {
      ctx.arc(op.at.x, op.at.y, PIN_RADIUS * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2 * scale;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.round(14 * scale)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(++pinNo), op.at.x, op.at.y + scale);
      ctx.restore();
    } else if (op.tool === "text") {
      ctx.font = `600 ${Math.round(20 * scale)}px system-ui, sans-serif`;
      ctx.textBaseline = "top";
      ctx.fillText(op.text, op.at.x, op.at.y);
    }
  }
}


type DrawProps = {
  imageUrl: string;
  /** `annotate` (34.9e): dialog dari lampiran composer; mulai dengan alat Pin dan tombol "Done". */
  variant?: "draw" | "annotate";
  fileName?: string;
  initialOps?: DrawOp[];
  sendLabel?: string;
  disabledReason?: string;
  onSend: (png: File, ops: DrawOp[]) => void;
  onCancel: () => void;
};

/**
 * Kanvas Draw on screenshot (34.9) + anotasi pin (34.9e): Pen, Arrow, Box, Text, Pin, Undo. Komponen umum: menerima gambar data URL dan mengembalikan
 * PNG (dengan pin bernomor tergambar) plus daftar op lewat `onSend`; tidak tahu apa pun tentang chat atau browser. Teks dimasukkan lewat kolom biasa lalu
 * diklik ke kanvas (tanpa `window.prompt`). Pin: klik menaruh, seret memindah, catatan diedit/dihapus di daftar; semua perubahan bisa di-Undo.
 */
export function DrawOnScreenshot({ imageUrl, variant = "draw", fileName, initialOps, sendLabel, disabledReason, onSend, onCancel }: DrawProps) {
  const annotate = variant === "annotate";
  const label = sendLabel ?? (annotate ? "Done" : "Send to chat");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [ops, setOps] = useState<DrawOp[]>(initialOps ?? []);
  const [past, setPast] = useState<DrawOp[][]>([]);
  const [draft, setDraft] = useState<DrawOp | null>(null);
  const [tool, setTool] = useState<DrawTool>(annotate ? "pin" : "pen");
  const [text, setText] = useState("");
  const [ready, setReady] = useState(false);
  const [focusOp, setFocusOp] = useState<number | null>(null);
  const drag = useRef<{ index: number; before: DrawOp[]; moved: boolean } | null>(null);
  const editing = useRef(false);

  const pinIdx = ops.flatMap((op, i) => (op.tool === "pin" ? [i] : []));
  const pins = pinsFromOps(ops);
  const commit = (next: DrawOp[]) => {
    setPast((current) => [...current, ops]);
    setOps(next);
  };
  const undo = () => {
    const last = past[past.length - 1];
    if (!last) return;
    setOps(last);
    setPast((current) => current.slice(0, -1));
  };

  const redraw = useCallback((all: DrawOp[]) => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !image || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    paint(ctx, all, Math.max(1, canvas.width / 900));
  }, []);

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = image.naturalWidth || 1;
      canvas.height = image.naturalHeight || 1;
      imageRef.current = image;
      setReady(true);
    };
    image.src = imageUrl;
  }, [imageUrl]);
  useEffect(() => redraw(draft ? [...ops, draft] : ops), [ops, draft, ready, redraw]);
  useEffect(() => {
    if (focusOp === null) return;
    document.querySelector<HTMLInputElement>(`[data-draw-pin-note="${focusOp}"]`)?.focus();
    setFocusOp(null);
  }, [focusOp]);

  const at = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || canvas.width;
    const h = rect.height || canvas.height;
    return { x: ((event.clientX - rect.left) / w) * canvas.width, y: ((event.clientY - rect.top) / h) * canvas.height };
  };
  const down = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const p = at(event);
    if (tool === "text") {
      const value = text.trim().slice(0, MAX_DRAW_TEXT);
      if (value) commit([...ops, { tool: "text", at: p, text: value }]);
      return;
    }
    if (tool === "pin") {
      const reach = PIN_RADIUS * Math.max(1, event.currentTarget.width / 900);
      const hit = pinIdx.findLast((i) => {
        const op = ops[i] as { at: Point };
        return Math.hypot(op.at.x - p.x, op.at.y - p.y) <= reach;
      });
      if (hit !== undefined) {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        drag.current = { index: hit, before: ops, moved: false };
      } else if (pins.length < MAX_PINS) {
        commit([...ops, { tool: "pin", at: p, text: "" }]);
        setFocusOp(ops.length);
      }
      return;
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDraft(tool === "pen" ? { tool, points: [p] } : { tool, from: p, to: p });
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (d) {
      const p = at(event);
      d.moved = true;
      setOps((current) => current.map((op, i) => (i === d.index && op.tool === "pin" ? { ...op, at: p } : op)));
      return;
    }
    if (!draft || "text" in draft) return;
    const p = at(event);
    setDraft(draft.tool === "pen" ? { ...draft, points: [...draft.points, p] } : { ...draft, to: p });
  };
  const up = () => {
    const d = drag.current;
    if (d) {
      drag.current = null;
      if (d.moved) setPast((current) => [...current, d.before]);
      return;
    }
    if (draft) commit([...ops, draft]);
    setDraft(null);
  };
  const setNote = (index: number, value: string) => {
    if (!editing.current) {
      editing.current = true;
      setPast((current) => [...current, ops]);
    }
    setOps((current) => current.map((op, i) => (i === index && op.tool === "pin" ? { ...op, text: value.slice(0, MAX_PIN_NOTE) } : op)));
  };
  const send = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    redraw(ops);
    canvas.toBlob((blob) => {
      if (blob) onSend(new File([blob], fileName ?? `web-drawing-${Date.now()}.png`, { type: "image/png" }), ops);
    }, "image/png");
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent aria-modal="true" data-draw-on-screenshot="" size="lg">
        <DialogTitle>{annotate ? "Annotate image" : "Draw on screenshot"}</DialogTitle>
        <DialogDescription>
          {annotate
            ? "Click the image to drop a numbered pin and add a short note. Nothing is sent until you press Send in the chat."
            : `Mark up the page, then send it to the side chat. Nothing is sent until you press ${label}.`}
        </DialogDescription>
        <div role="toolbar" aria-label="Drawing tools" className="flex flex-wrap items-center gap-1">
          {TOOLS.map(({ id, label: toolLabel, Icon }) => (
            <Button key={id} type="button" size={28} variant={tool === id ? "secondary" : "plain"} aria-pressed={tool === id} data-draw-tool={id} onClick={() => setTool(id)}>
              <Icon aria-hidden="true" className="icon-sm" />
              {toolLabel}
            </Button>
          ))}
          <Button type="button" size={28} variant="plain" data-draw-undo="" disabled={past.length === 0} onClick={undo}>
            <Undo2 aria-hidden="true" className="icon-sm" />
            Undo
          </Button>
          {tool === "text" ? (
            <input
              type="text"
              aria-label="Text to place"
              placeholder="Type, then click the image"
              maxLength={MAX_DRAW_TEXT}
              value={text}
              data-draw-text=""
              className="h-7 min-w-0 flex-1 rounded-md border-hairline bg-background px-2 text-footnote text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-accent"
              onChange={(event) => setText(event.target.value)}
            />
          ) : null}
          {tool === "pin" || pins.length > 0 ? (
            <span data-draw-pin-count="" className="ml-auto text-footnote text-muted-foreground">
              {pins.length} of {MAX_PINS} pins
            </span>
          ) : null}
        </div>
        <div className="max-h-[60vh] overflow-auto rounded-md border-hairline bg-surface">
          <canvas
            ref={canvasRef}
            data-draw-canvas=""
            data-draw-ops={ops.length}
            aria-label="Screenshot canvas"
            className="block h-auto w-full touch-none cursor-crosshair"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          />
        </div>
        {pinIdx.length > 0 ? (
          <ul data-draw-pins="" aria-label="Pin notes" className="flex max-h-40 flex-col gap-1 overflow-y-auto">
            {pinIdx.map((opIndex, n) => (
              <li key={opIndex} className="flex items-center gap-2 rounded-md px-1.5 py-1">
                <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full bg-destructive text-caption font-semibold text-destructive-foreground">
                  {n + 1}
                </span>
                <input
                  type="text"
                  aria-label={`Note for pin ${n + 1}`}
                  placeholder="Add a short note"
                  maxLength={MAX_PIN_NOTE}
                  value={(ops[opIndex] as { text: string }).text}
                  data-draw-pin-note={opIndex}
                  className="h-7 min-w-0 flex-1 rounded-md border-hairline bg-background px-2 text-footnote text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-accent"
                  onChange={(event) => setNote(opIndex, event.target.value)}
                  onBlur={() => (editing.current = false)}
                />
                <Button type="button" size={28} variant="plain" data-draw-pin-delete={opIndex} aria-label={`Delete pin ${n + 1}`} onClick={() => commit(ops.filter((_, i) => i !== opIndex))}>
                  <X aria-hidden="true" className="icon-sm" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {disabledReason ? <p data-draw-hint="" className="text-footnote text-muted-foreground">{disabledReason}</p> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" variant="primary" data-draw-send="" disabled={!ready || Boolean(disabledReason)} onClick={send}>
            {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
