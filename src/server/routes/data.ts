import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../app';
import { exportCsv, leadImportTemplate } from '../services/export';
import { LEAD_COLUMNS, MAX_IMPORT_ROWS, importLeads } from '../services/import-leads';
import { catalogRepository } from '../repositories/catalogs';
import { stageRepository } from '../repositories/stages';
import { csvFileName } from '../../lib/csv';
import { EXPORT_ENTITIES, importLeadsInput, leadFilters } from '../../lib/validation';
import { validate } from './validate';

const csvHeaders = (fileName: string) => ({
  'content-type': 'text/csv; charset=utf-8',
  'content-disposition': `attachment; filename="${fileName}"`,
  'cache-control': 'no-store',
});

/** Exportación: GET /api/export/{leads|messages|follow-ups|companies|templates}. Los leads aceptan los filtros del listado. */
export const exportRoutes = new Hono<AppEnv>().get(
  '/:entity',
  validate('param', z.object({ entity: z.enum(EXPORT_ENTITIES) })),
  validate('query', leadFilters),
  async (c) => {
    const { entity } = c.req.valid('param');
    const csv = await exportCsv(c.var.db, entity, entity === 'leads' ? c.req.valid('query') : {});
    return c.body(csv, 200, csvHeaders(csvFileName(entity)));
  },
);

export const importRoutes = new Hono<AppEnv>()
  // Formato admitido y valores válidos de los catálogos.
  .get('/leads/format', async (c) => {
    const [contactTypes, channels, stages] = await Promise.all([
      catalogRepository(c.var.db, 'contact-types').list(),
      catalogRepository(c.var.db, 'channels').list(),
      stageRepository(c.var.db).list(),
    ]);
    return c.json({
      columns: LEAD_COLUMNS,
      maxRows: MAX_IMPORT_ROWS,
      contactTypes: contactTypes.map((t) => t.name),
      channels: channels.map((ch) => ch.name),
      stages: stages.map((s) => s.name),
    });
  })
  .get('/leads/template', async (c) => c.body(await leadImportTemplate(c.var.db), 200, csvHeaders('plantilla-importar-leads.csv')))
  // dryRun = true (por defecto) solo revisa; dryRun = false importa las filas válidas.
  .post('/leads', validate('json', importLeadsInput), async (c) => c.json(await importLeads(c.var.db, c.req.valid('json'))));
