import { Hono } from 'hono';
import type { AppEnv } from '../app';
import { deleteOrExplain, notFound } from '../errors';
import { catalogRepository, type CatalogKey } from '../repositories/catalogs';
import { stageRepository } from '../repositories/stages';
import { companyRepository } from '../repositories/companies';
import { catalogInput, companyInput, stageInput } from '../../lib/validation';
import { idParam, validate } from './validate';

const labels: Record<CatalogKey, string> = {
  'contact-types': 'Tipo de contacto',
  channels: 'Canal',
};

/** CRUD de los catálogos de nombre + descripción (tipos de contacto y canales). */
export function catalogRoutes(key: CatalogKey) {
  const label = labels[key];
  return new Hono<AppEnv>()
    .get('/', async (c) => c.json(await catalogRepository(c.var.db, key).listWithUsage()))
    .get('/:id', idParam, async (c) => {
      const row = await catalogRepository(c.var.db, key).get(c.req.valid('param').id);
      if (!row) throw notFound(label);
      return c.json(row);
    })
    .post('/', validate('json', catalogInput), async (c) => {
      const row = await catalogRepository(c.var.db, key).create(c.req.valid('json'));
      return c.json(row, 201);
    })
    .put('/:id', idParam, validate('json', catalogInput), async (c) => {
      const row = await catalogRepository(c.var.db, key).update(c.req.valid('param').id, c.req.valid('json'));
      if (!row) throw notFound(label);
      return c.json(row);
    })
    .delete('/:id', idParam, async (c) => {
      const row = await deleteOrExplain(
        () => catalogRepository(c.var.db, key).remove(c.req.valid('param').id),
        `No se puede borrar: hay leads o mensajes que usan este ${label.toLowerCase()}. Cámbialos antes.`,
      );
      if (!row) throw notFound(label);
      return c.body(null, 204);
    });
}

export const stageRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json(await stageRepository(c.var.db).listWithUsage()))
  .get('/:id', idParam, async (c) => {
    const row = await stageRepository(c.var.db).get(c.req.valid('param').id);
    if (!row) throw notFound('Etapa', true);
    return c.json(row);
  })
  .post('/', validate('json', stageInput), async (c) => {
    return c.json(await stageRepository(c.var.db).create(c.req.valid('json')), 201);
  })
  .put('/:id', idParam, validate('json', stageInput), async (c) => {
    const row = await stageRepository(c.var.db).update(c.req.valid('param').id, c.req.valid('json'));
    if (!row) throw notFound('Etapa', true);
    return c.json(row);
  })
  .delete('/:id', idParam, async (c) => {
    const row = await deleteOrExplain(
      () => stageRepository(c.var.db).remove(c.req.valid('param').id),
      'No se puede borrar: hay leads en esta etapa. Muévelos antes a otra.',
    );
    if (!row) throw notFound('Etapa', true);
    return c.body(null, 204);
  });

export const companyRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json(await companyRepository(c.var.db).listWithUsage()))
  .get('/:id', idParam, async (c) => {
    const row = await companyRepository(c.var.db).get(c.req.valid('param').id);
    if (!row) throw notFound('Agencia', true);
    return c.json(row);
  })
  .post('/', validate('json', companyInput), async (c) => {
    return c.json(await companyRepository(c.var.db).create(c.req.valid('json')), 201);
  })
  .put('/:id', idParam, validate('json', companyInput), async (c) => {
    const row = await companyRepository(c.var.db).update(c.req.valid('param').id, c.req.valid('json'));
    if (!row) throw notFound('Agencia', true);
    return c.json(row);
  })
  .delete('/:id', idParam, async (c) => {
    const row = await companyRepository(c.var.db).remove(c.req.valid('param').id);
    if (!row) throw notFound('Agencia', true);
    return c.body(null, 204);
  });
