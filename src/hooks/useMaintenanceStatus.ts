import { useEffect, useState } from 'react';
import { getMaintenanceEnabled } from '../lib/maintenanceSettings';

export function useMaintenanceStatus({ refreshKey = 0, watch = false } = {}) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let activeRequest: AbortController | undefined;
    const refresh = async () => {
      activeRequest?.abort();
      const request = new AbortController();
      activeRequest = request;
      try {
        const status = await getMaintenanceEnabled(request.signal);
        if (!request.signal.aborted) {
          setEnabled(status);
          setHasError(false);
        }
      } catch {
        if (!request.signal.aborted) setHasError(true);
      }
    };
    void refresh();
    if (!watch) return () => activeRequest?.abort();

    const refreshVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const interval = window.setInterval(refreshVisible, 30_000);
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      activeRequest?.abort();
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [refreshKey, watch]);

  return { enabled, hasError, setEnabled };
}
