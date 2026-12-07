import { useRef, useState } from "react";
import { IconCamera, IconClose } from "./icons";

/** Compress an image file to a small JPEG data URL (keeps IndexedDB light). */
export async function fileToDataUrl(file: File, maxDim = 1280, quality = 0.78): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file (JPEG, PNG or WebP).");
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") reject(new Error("That file could not be read as a data URL."));
      else resolve(result);
    };
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("That image could not be decoded."));
    el.src = raw;
  });

  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return raw;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

export function PhotoField({
  label,
  help,
  value,
  onChange,
  required,
}: {
  label: string;
  help?: string;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  required?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await fileToDataUrl(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field full">
      <label>
        {label} {required && <span style={{ color: "var(--red)" }}>*</span>}
      </label>
      {value ? (
        <div className="row" style={{ alignItems: "flex-start", gap: 10 }}>
          <img src={value} alt={label} className="photo-thumb" style={{ width: 150, maxHeight: 96 }} />
          <div className="stack" style={{ gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={() => inputRef.current?.click()}>
              <IconCamera size={14} /> Replace
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange(null)}>
              <IconClose size={13} /> Remove
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="drop"
          style={{ width: "100%" }}
          onClick={() => inputRef.current?.click()}
        >
          <IconCamera size={20} />
          <div style={{ marginTop: 4 }}>{busy ? "Compressing photo…" : "Take or choose a photo"}</div>
          <div className="tiny muted">Stored with the record. Keep it legible.</div>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label={label}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {help && !error && <span className="help">{help}</span>}
      {error && (
        <span className="help" style={{ color: "var(--red)" }}>
          {error}
        </span>
      )}
    </div>
  );
}
