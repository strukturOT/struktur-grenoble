import { useEffect, useState } from 'react';
import { getPurchasesEnabled } from '../lib/purchases';
import { PURCHASES_PAUSED_MESSAGE, PURCHASES_UNAVAILABLE_MESSAGE } from '../../supabase/functions/_shared/purchases';

type PurchaseStatus = 'loading' | 'open' | 'paused' | 'unavailable';

const notices = {
  loading: 'Vérification de la disponibilité des achats…',
  open: '',
  paused: PURCHASES_PAUSED_MESSAGE,
  unavailable: PURCHASES_UNAVAILABLE_MESSAGE,
};

export function usePurchasesEnabled(refreshKey = 0) {
  const [status, setStatus] = useState<PurchaseStatus>('loading');

  useEffect(() => {
    let controller: AbortController;
    const refresh = async () => {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const enabled = await getPurchasesEnabled(request.signal);
        if (!request.signal.aborted) setStatus(enabled ? 'open' : 'paused');
      } catch {
        if (!request.signal.aborted) setStatus('unavailable');
      }
    };

    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refresh);
    };
  }, [refreshKey]);

  return { status, enabled: status === 'open', notice: notices[status] };
}
