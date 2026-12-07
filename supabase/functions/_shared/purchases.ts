export const PURCHASES_SETTING_KEY = 'purchases_enabled';
export const PURCHASES_PAUSED_MESSAGE = 'Les achats en ligne sont temporairement suspendus. Vous pouvez toujours consulter la boutique.';
export const PURCHASES_UNAVAILABLE_MESSAGE = 'Impossible de vérifier si les achats sont ouverts. Réessayez dans quelques instants.';

export function readPurchasesEnabled(setting: { value: unknown } | null): boolean {
  if (!setting) return true;
  if (typeof setting.value !== 'boolean') throw new Error(PURCHASES_UNAVAILABLE_MESSAGE);
  return setting.value;
}
