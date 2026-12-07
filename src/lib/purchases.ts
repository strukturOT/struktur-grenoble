import { supabase } from './supabase';
import { PURCHASES_SETTING_KEY, PURCHASES_UNAVAILABLE_MESSAGE, readPurchasesEnabled } from '../../supabase/functions/_shared/purchases';

export async function getPurchasesEnabled(signal?: AbortSignal): Promise<boolean> {
  if (!supabase) throw new Error(PURCHASES_UNAVAILABLE_MESSAGE);
  const query = supabase.from('site_settings').select('value').eq('key', PURCHASES_SETTING_KEY);
  const { data, error } = await (signal ? query.abortSignal(signal) : query).maybeSingle();
  if (error) throw new Error(PURCHASES_UNAVAILABLE_MESSAGE);
  return readPurchasesEnabled(data);
}

export async function savePurchasesEnabled(enabled: boolean): Promise<void> {
  if (!supabase) throw new Error(PURCHASES_UNAVAILABLE_MESSAGE);
  const { data, error } = await supabase.functions.invoke('create-checkout-session', { method: 'PUT', body: { enabled } });
  if (data?.enabled === enabled && !error) return;

  const context = (error as { context?: Response } | null)?.context;
  const payload = await context?.clone().json().catch(() => null);
  throw new Error(payload?.error || 'Impossible d’enregistrer le statut des ventes. Réessayez.');
}
