export const MAINTENANCE_SETTING_KEY: string;
export function readMaintenanceEnabled(setting: { value: unknown } | null): boolean;
export function isAdminPath(pathname: string): boolean;
export function isAdminSignIn(pathname: string, search: string): boolean;
export const maintenanceMarkup: string;
