import { ArrowUpRight, Pencil, Square, Type, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";

export type DrawTool = "pen" | "arrow" | "box" | "text";
type Point = { x: number; y: number };
export type DrawOp = { tool: "pen"; points: Point[] } | { tool: "arrow" | "box"; from: Point; to: Point } | { tool: "text"; at: Point; text: string };

const TOOLS: { id: DrawTool; label: string; Icon: typeof Pencil }[] = [
  { id: "pen", label: "Pen", Icon: Pencil },
  { id: "arrow", label: "Arrow", Icon: ArrowUpRight },
  { id: "box", label: "Box", Icon: Square },
  { id: "text", label: "Text", Icon: Type },
];
export const MAX_DRAW_TEXT = 120;
// Warna coretan ada di gambar yang dikirim (bukan UI), jadi tetap merah kontras tinggi di tema terang maupun gelap.
const INK = "#ff3b30";

function paint(ctx: CanvasRenderingContext2D, ops: DrawOp[], scale: number) {
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 3 * scale;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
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
    } else if (op.tool === "text") {
      ctx.font = `600 ${Math.round(20 * scale)}px system-ui, sans-serif`;
      ctx.textBaseline = "top";
      ctx.fillText(op.text, op.at.x, op.at.y);
    }
  }
}

/**
 * Kanvas Draw on screenshot (34.9): Pen, Arrow, Box, Text, Undo. Komponen umum (34.9e memakainya lagi): menerima gambar data URL dan mengembalikan
 * PNG lewat `onSend`; tidak tahu apa pun tentang chat atau browser. Teks dimasukkan lewat kolom biasa lalu diklik ke kanvas (tanpa `window.prompt`).
 */
export function DrawOnScreenshot({ imageUrl, sendLabel = "Send to chat", disabledReason, onSend, onCancel }: { imageUrl: string; sendLabel?: string; disabledReason?: string; onSend: (png: File) => void; onCancel: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [ops, setOps] = useState<DrawOp[]>([]);
  const [draft, setDraft] = useState<DrawOp | null>(null);
  const [tool, setTool] = useState<DrawTool>("pen");
  const [text, setText] = useState("");
  const [ready, setReady] = useState(false);

  const redraw = useCallback(
    (all: DrawOp[]) => {
      const canvas = canvasRef.current;
      const image = imageRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !image || !ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      paint(ctx, all, Math.max(1, canvas.width / 900));
    },
    [],
  );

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
      if (value) setOps((current) => [...current, { tool: "text", at: p, text: value }]);
      return;
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDraft(tool === "pen" ? { tool, points: [p] } : { tool, from: p, to: p });
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draft || draft.tool === "text") return;
    const p = at(event);
    setDraft(draft.tool === "pen" ? { ...draft, points: [...draft.points, p] } : { ...draft, to: p });
  };
  const up = () => {
    if (draft) setOps((current) => [...current, draft]);
    setDraft(null);
  };
  const send = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    redraw(ops);
    canvas.toBlob((blob) => {
      if (blob) onSend(new File([blob], `web-drawing-${Date.now()}.png`, { type: "image/png" }));
    }, "image/png");
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent aria-modal="true" data-draw-on-screenshot="" size="lg">
        <DialogTitle>Draw on screenshot</DialogTitle>
        <DialogDescription>Mark up the page, then send it to the side chat. Nothing is sent until you press {sendLabel}.</DialogDescription>
        <div role="toolbar" aria-label="Drawing tools" className="flex flex-wrap items-center gap-1">
          {TOOLS.map(({ id, label, Icon }) => (
            <Button key={id} type="button" size={28} variant={tool === id ? "secondary" : "plain"} aria-pressed={tool === id} data-draw-tool={id} onClick={() => setTool(id)}>
              <Icon aria-hidden="true" className="icon-sm" />
              {label}
            </Button>
          ))}
          <Button type="button" size={28} variant="plain" data-draw-undo="" disabled={ops.length === 0} onClick={() => setOps((current) => current.slice(0, -1))}>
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
        {disabledReason ? <p data-draw-hint="" className="text-footnote text-muted-foreground">{disabledReason}</p> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" variant="primary" data-draw-send="" disabled={!ready || Boolean(disabledReason)} onClick={send}>
            {sendLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
