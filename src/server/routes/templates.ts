import { Hono } from 'hono';
import type { AppEnv } from '../app';
import { notFound } from '../errors';
import { leadRepository } from '../repositories/leads';
import { templateRepository } from '../repositories/templates';
import { renderTemplate, unknownPlaceholders } from '../../lib/templates';
import { renderTemplateInput, templateInput } from '../../lib/validation';
import { idParam, validate } from './validate';

export const templateRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json(await templateRepository(c.var.db).list()))
  .get('/:id', idParam, async (c) => {
    const row = await templateRepository(c.var.db).get(c.req.valid('param').id);
    if (!row) throw notFound('Plantilla', true);
    return c.json(row);
  })
  .post('/', validate('json', templateInput), async (c) => {
    const input = c.req.valid('json');
    const row = await templateRepository(c.var.db).create(input);
    return c.json({ ...row, unknownPlaceholders: unknownPlaceholders(input.content) }, 201);
  })
  .put('/:id', idParam, validate('json', templateInput), async (c) => {
    const input = c.req.valid('json');
    const row = await templateRepository(c.var.db).update(c.req.valid('param').id, input);
    if (!row) throw notFound('Plantilla', true);
    return c.json({ ...row, unknownPlaceholders: unknownPlaceholders(input.content) });
  })
  .delete('/:id', idParam, async (c) => {
    const row = await templateRepository(c.var.db).remove(c.req.valid('param').id);
    if (!row) throw notFound('Plantilla', true);
    return c.body(null, 204);
  })
  // Texto de la plantilla con los datos de un lead (no registra ningún mensaje).
  .post('/:id/render', idParam, validate('json', renderTemplateInput), async (c) => {
    const template = await templateRepository(c.var.db).get(c.req.valid('param').id);
    if (!template) throw notFound('Plantilla', true);
    const lead = await leadRepository(c.var.db).get(c.req.valid('json').leadId);
    if (!lead) throw notFound('Lead');
    const { text, missing } = renderTemplate(template.content, lead);
    return c.json({ templateId: template.id, leadId: lead.id, channelId: template.channelId, text, missingPlaceholders: missing });
  });
