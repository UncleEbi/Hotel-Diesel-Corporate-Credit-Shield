import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { IconChevronRight, IconClose } from "../components/icons";

type SheetCtx = {
  open: (node: ReactNode, opts?: { wide?: boolean }) => void;
  close: () => void;
};

const SheetContext = createContext<SheetCtx | null>(null);

export function SheetProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<{ node: ReactNode; wide?: boolean } | null>(null);

  const close = useCallback(() => setSheet(null), []);
  const open = useCallback((node: ReactNode, opts?: { wide?: boolean }) => setSheet({ node, wide: opts?.wide }), []);

  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [sheet, close]);

  const value = useMemo(() => ({ open, close }), [open, close]);

  return (
    <SheetContext.Provider value={value}>
      {children}
      {sheet && (
        <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className={`sheet ${sheet.wide ? "wide" : ""}`} role="dialog" aria-modal="true">
            {sheet.node}
          </div>
        </div>
      )}
    </SheetContext.Provider>
  );
}

export function useSheet() {
  const ctx = useContext(SheetContext);
  if (!ctx) throw new Error("useSheet must be used inside SheetProvider");
  return ctx;
}

export function SheetHeader({ title, sub, onClose }: { title: string; sub?: string; onClose: () => void }) {
  return (
    <div className="sheet-head">
      <div>
        <h2>{title}</h2>
        {sub && <p className="sub">{sub}</p>}
      </div>
      <button className="icon-btn right" onClick={onClose} aria-label="Close panel" style={{ marginLeft: "auto" }}>
        <IconClose size={19} />
      </button>
    </div>
  );
}

export function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="btn btn-ghost btn-sm" onClick={onClick} style={{ marginLeft: -10 }}>
      <span style={{ transform: "rotate(180deg)", display: "grid" }}>
        <IconChevronRight size={15} />
      </span>
      {label}
    </button>
  );
}

export interface ConfirmOptions {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const confirm = useCallback((next: ConfirmOptions) => setOpts(next), []);
  const node = opts ? (
    <ConfirmDialog
      {...opts}
      onCancel={() => setOpts(null)}
      onConfirm={() => {
        opts.onConfirm();
        setOpts(null);
      }}
    />
  ) : null;
  return { confirm, node };
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
  danger,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <p>{body}</p>
        <div className="dialog-actions">
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
