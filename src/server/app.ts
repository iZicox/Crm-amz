import { Hono } from 'hono';
import { db } from './context';
import type { Db } from './db/client';
import { HttpError, fromDbError } from './errors';
import { catalogRoutes, companyRoutes, stageRoutes } from './routes/catalogs';
import { followUpRoutes, leadRoutes, messageRoutes } from './routes/leads';
import { mcpTokenRoutes } from './routes/mcp-tokens';
import { templateRoutes } from './routes/templates';
import { exportRoutes, importRoutes } from './routes/data';
import { dashboardRepository } from './repositories/dashboard';

export type AppEnv = { Variables: { db: Db } };

/** API REST del CRM, montada en /api. */
export const api = new Hono<AppEnv>()
  .use(async (c, next) => {
    c.set('db', db());
    await next();
  })
  .get('/dashboard', async (c) => c.json(await dashboardRepository(c.var.db).summary()))
  .route('/contact-types', catalogRoutes('contact-types'))
  .route('/channels', catalogRoutes('channels'))
  .route('/stages', stageRoutes)
  .route('/companies', companyRoutes)
  .route('/leads', leadRoutes)
  .route('/messages', messageRoutes)
  .route('/follow-ups', followUpRoutes)
  .route('/message-templates', templateRoutes)
  .route('/export', exportRoutes)
  .route('/import', importRoutes)
  .route('/mcp-tokens', mcpTokenRoutes)
  .notFound((c) => c.json({ error: 'Ruta no encontrada.' }, 404))
  .onError((error, c) => {
    const known = error instanceof HttpError ? error : fromDbError(error);
    if (known) return c.json({ error: known.message }, known.status);
    console.error(error);
    return c.json({ error: 'Error interno del servidor.' }, 500);
  });

export type Api = typeof api;
