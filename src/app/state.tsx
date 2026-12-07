import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Store } from "../lib/db";
import type { UserProfile } from "../lib/types";
import { DEMO } from "../lib/seed";

interface AppState {
  store: Store | null;
  loading: boolean;
  loadError: string | null;
  user: UserProfile | null;
  signIn: (userId: string) => void;
  signOut: () => void;
  version: number;
  refresh: () => void;
  toast: (message: string, kind?: "ok" | "error") => void;
  resetDemo: () => Promise<void>;
  offline: boolean;
}

const Ctx = createContext<AppState | null>(null);

interface Toast {
  id: number;
  message: string;
  kind: "ok" | "error";
}

const SESSION_KEY = "leakage-shield:user";

/** Browsers can deny storage (private mode, blocked cookies, a sandboxed iframe).
 *  The app must still run — it just forgets the seat between visits. */
function readSession(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function writeSession(id: string | null): void {
  try {
    if (id) localStorage.setItem(SESSION_KEY, id);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage unavailable — session is in-memory only */
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [offline, setOffline] = useState(!navigator.onLine);
  const toastSeq = useRef(1);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await Store.load();
        if (cancelled) return;
        setStore(s);
        const saved = readSession();
        const profile = saved ? s.user(saved) : null;
        setUser(profile ?? null);
      } catch (err) {
        console.error(err);
        setLoadError(err instanceof Error ? err.message : "Could not open the local database.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const toast = useCallback((message: string, kind: "ok" | "error" = "ok") => {
    const id = toastSeq.current++;
    setToasts((t) => [...t, { id, message, kind }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 4200);
  }, []);

  const signIn = useCallback(
    (userId: string) => {
      if (!store) return;
      const profile = store.user(userId);
      if (!profile) return;
      writeSession(profile.id);
      setUser(profile);
    },
    [store],
  );

  const signOut = useCallback(() => {
    writeSession(null);
    setUser(null);
  }, []);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  const resetDemo = useCallback(async () => {
    if (!store) return;
    await store.reset();
    setVersion((v) => v + 1);
    toast("Demo data restored to the seeded Yenagoa property.");
  }, [store, toast]);

  const value = useMemo(
    () => ({
      store,
      loading,
      loadError,
      user,
      signIn,
      signOut,
      version,
      refresh,
      toast,
      resetDemo,
      offline,
    }),
    [store, loading, loadError, user, signIn, signOut, version, refresh, toast, resetDemo, offline],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === "error" ? "error" : ""}`}>
            <span>{t.message}</span>
            <button className="x" aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
              ✕
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useApp(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

/** Store tied to the current refresh version; re-renders views after writes. */
export function useStore(): Store {
  const { store, version } = useApp();
  void version;
  if (!store) throw new Error("Store is not ready");
  return store;
}

export const DEMO_OWNER = DEMO.ownerId;
