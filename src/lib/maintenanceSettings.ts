import { MAINTENANCE_SETTING_KEY, readMaintenanceEnabled } from './maintenance.mjs';
import { supabase } from './supabase';

export async function getMaintenanceEnabled(signal: AbortSignal): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.from('site_settings').select('value')
    .eq('key', MAINTENANCE_SETTING_KEY).abortSignal(signal).maybeSingle();
  if (error) throw new Error('Impossible de lire le statut de maintenance.');
  return readMaintenanceEnabled(data);
}

export async function saveMaintenanceEnabled(enabled: boolean): Promise<boolean> {
  if (!supabase) throw new Error('La boutique n’est pas configurée.');
  const { data, error } = await supabase.from('site_settings')
    .upsert({ key: MAINTENANCE_SETTING_KEY, value: enabled, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    .select('value').single();
  if (error || !data) throw new Error('Impossible d’enregistrer le statut de maintenance. Vérifiez votre accès administrateur.');
  return readMaintenanceEnabled(data);
}
