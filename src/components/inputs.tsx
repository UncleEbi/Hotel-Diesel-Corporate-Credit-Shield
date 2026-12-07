import { useEffect, useRef, useState } from "react";
import { useSheet } from "../app/sheet";
import { SheetHeader } from "../app/sheet";
import { IconClose, IconPen } from "./icons";

export function usePhotoViewer() {
  const { open, close } = useSheet();
  return (src: string, caption?: string) =>
    open(
      <>
        <SheetHeader title="Document photo" sub={caption ?? "Attached to this record"} onClose={close} />
        <div className="sheet-body" style={{ background: "var(--paper-deep)" }}>
          <img src={src} alt={caption ?? "Uploaded document"} style={{ width: "100%", borderRadius: 4, background: "#fff" }} />
          <p className="tiny muted" style={{ marginTop: 10 }}>
            Stored as a compressed attachment. In production this is a Supabase Storage object in the property&apos;s
            private bucket, served through a signed URL.
          </p>
        </div>
      </>,
      { wide: true },
    );
}

export function SignaturePad({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (dataUrl: string | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const empty = useRef(true);
  const [hasInk, setHasInk] = useState(!!value);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * ratio));
    canvas.height = Math.max(1, Math.round(rect.height * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#12333b";
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const p = point(e);
    drawing.current = true;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const p = point(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    if (empty.current) {
      empty.current = false;
      setHasInk(true);
    }
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const canvas = canvasRef.current;
    if (canvas) onChange(canvas.toDataURL("image/png"));
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    empty.current = true;
    setHasInk(false);
    onChange(null);
  };

  return (
    <div>
      <div className="sig-pad">
        <canvas
          ref={canvasRef}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          aria-label="Client signature drawing area"
          role="img"
        />
        {!hasInk && <span className="sig-hint">Sign here with a finger or stylus</span>}
        {hasInk && (
          <button type="button" className="btn btn-sm sig-clear" onClick={clear}>
            <IconClose size={13} /> Clear
          </button>
        )}
      </div>
      {hasInk && (
        <p className="tiny" style={{ color: "var(--teal)", marginTop: 5 }}>
          <IconPen size={11} style={{ verticalAlign: "-1px", marginRight: 3 }} />
          Signature captured and will be attached to the charge.
        </p>
      )}
    </div>
  );
}
