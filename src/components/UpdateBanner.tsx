import { useEffect, useState } from "react";
import { IconDownload } from "./icons";

/**
 * Shown when a new service worker has finished installing and is waiting.
 * Updating is the user's call: a reload mid-shift would lose an unsaved
 * shift reading, so we wait to be asked.
 */
export function UpdateBanner() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const onReady = () => setReady(true);
    window.addEventListener("leakage-shield:update-ready", onReady);
    return () => window.removeEventListener("leakage-shield:update-ready", onReady);
  }, []);

  if (!ready) return null;

  return (
    <div className="update-banner" role="status">
      <span>A newer version of Leakage Shield is ready.</span>
      <button
        className="btn btn-sm"
        onClick={() => {
          // The waiting worker takes over; a reload then serves the new build.
          window.location.reload();
        }}
      >
        <IconDownload size={13} /> Reload to update
      </button>
      <button className="link tiny" onClick={() => setReady(false)}>
        Later
      </button>
    </div>
  );
}
