import { useState } from 'react';
import { usePurchasesEnabled } from '../hooks/usePurchasesEnabled';
import { savePurchasesEnabled } from '../lib/purchases';

const statusLabels = {
  loading: 'Chargement…',
  open: 'Achats en ligne ouverts',
  paused: 'Mode consultation actif',
  unavailable: 'Statut indisponible',
};

export default function AdminPurchases({ refreshKey }: { refreshKey: number }) {
  const [revision, setRevision] = useState(0);
  const { status, enabled } = usePurchasesEnabled(refreshKey + revision);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const update = async (enable: boolean) => {
    setIsSaving(true);
    setMessage(null);
    try {
      await savePurchasesEnabled(enable);
      setMessage({ text: enable ? 'Les clients peuvent de nouveau commander.' : 'Le catalogue reste accessible. Les paiements sont suspendus.', error: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Impossible de modifier le statut des ventes.', error: true });
    } finally {
      setRevision((value) => value + 1);
      setIsSaving(false);
    }
  };

  return <section aria-label="Ventes en ligne" className="mt-8 border border-white/10 bg-[#0b0b0c] p-5">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 className="font-display text-2xl">Ventes en ligne</h2>
        <p className="mt-1 text-sm text-white/60">{statusLabels[status]}</p>
      </div>
      <button type="button" disabled={isSaving || status === 'loading' || status === 'unavailable'} onClick={() => void update(!enabled)} className="bg-struktur-orange px-5 py-3 text-xs font-medium uppercase tracking-[0.06em] text-white hover:bg-[#ff5511] disabled:cursor-not-allowed disabled:opacity-50">
        {isSaving ? 'Enregistrement…' : enabled ? 'Suspendre les achats' : 'Réactiver les achats'}
      </button>
    </div>
    {message && <p role={message.error ? 'alert' : 'status'} className={`mt-3 text-sm ${message.error ? 'text-red-500' : 'text-white/65'}`}>{message.text}</p>}
    {message?.error && status === 'paused' && <button type="button" disabled={isSaving} onClick={() => void update(false)} className="mt-3 text-sm underline underline-offset-4">Vérifier la fermeture des paiements</button>}
  </section>;
}
