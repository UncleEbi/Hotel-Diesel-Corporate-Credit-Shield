import { useCallback, useEffect, useState } from "react";

export interface Route {
  path: string;
  segments: string[];
  query: URLSearchParams;
}

function read(): Route {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const [pathname, search = ""] = raw.split("?");
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return {
    path,
    segments: path.split("/").filter(Boolean),
    query: new URLSearchParams(search),
  };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const onHash = () => setRoute(read());
    window.addEventListener("hashchange", onHash);
    if (!window.location.hash) window.history.replaceState(null, "", "#/");
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return route;
}

export function useNavigate() {
  return useCallback((to: string, opts?: { replace?: boolean }) => {
    const target = to.startsWith("#") ? to : `#${to.startsWith("/") ? to : `/${to}`}`;
    if (opts?.replace) {
      window.history.replaceState(null, "", target);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } else {
      window.location.hash = target.slice(1);
    }
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, []);
}

export function navigate(to: string): void {
  window.location.hash = to.startsWith("/") ? to : `/${to}`;
  window.scrollTo({ top: 0 });
}
