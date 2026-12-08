import publicConfig from '../.seo/public-config.json';
import { createMaintenanceMiddleware } from '../server/site-maintenance.mjs';

export const onRequest = createMaintenanceMiddleware(publicConfig);
