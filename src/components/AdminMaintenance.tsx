import { useState } from 'react';
import { useMaintenanceStatus } from '../hooks/useMaintenanceStatus';
import { saveMaintenanceEnabled } from '../lib/maintenanceSettings';

export default function AdminMaintenance({ refreshKey }: { refreshKey: number }) {
  const { enabled, hasError, setEnabled } = useMaintenanceStatus({ refreshKey });
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function toggle() {
    if (enabled === null || isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      setEnabled(await saveMaintenanceEnabled(!enabled));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Impossible d’enregistrer le statut de maintenance.');
    } finally {
      setIsSaving(false);
    }
  }

  const action = enabled ? 'Désactiver la maintenance' : 'Activer la maintenance';
  return <section aria-label="Maintenance du site" className="mt-8 border border-white/10 bg-[#0b0b0c] p-5">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 className="font-display text-2xl">Maintenance du site</h2>
        <p role="status" className="mt-1 text-sm text-white/60">{hasError ? 'Statut indisponible' : enabled === null ? 'Chargement…' : enabled ? 'Écran de maintenance affiché aux visiteurs' : 'Site accessible aux visiteurs'}</p>
        <p className="mt-1 text-sm text-white/60">Le réglage des ventes en ligne se gère séparément.</p>
      </div>
      <button type="button" onClick={() => void toggle()} disabled={enabled === null || hasError || isSaving} className="bg-struktur-orange px-5 py-3 text-xs font-medium uppercase tracking-[0.06em] text-white hover:bg-[#ff5511] disabled:cursor-not-allowed disabled:opacity-50">
        {isSaving ? 'Enregistrement…' : action}
      </button>
    </div>
    {saveError && <p role="alert" className="mt-3 text-sm text-red-500">{saveError}</p>}
  </section>;
}
