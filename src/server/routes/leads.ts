import { Hono } from 'hono';
import type { AppEnv } from '../app';
import { notFound } from '../errors';
import { followUpRepository, leadRepository, messageRepository } from '../repositories/leads';
import { followUpInput, leadFilters, staleQuery, leadInput, leadStageInput, messageInput } from '../../lib/validation';
import { idParam, validate } from './validate';

export const leadRoutes = new Hono<AppEnv>()
  .get('/', validate('query', leadFilters), async (c) => {
    return c.json(await leadRepository(c.var.db).list(c.req.valid('query')));
  })
  // Leads abiertos sin mensajes ni seguimiento programado desde hace `days` días.
  .get('/stale', validate('query', staleQuery), async (c) => {
    return c.json(await leadRepository(c.var.db).stale(c.req.valid('query').days));
  })
  .get('/:id', idParam, async (c) => {
    const { id } = c.req.valid('param');
    const lead = await leadRepository(c.var.db).get(id);
    if (!lead) throw notFound('Lead');
    const [messages, followUps] = await Promise.all([
      messageRepository(c.var.db).listForLead(id),
      followUpRepository(c.var.db).listForLead(id),
    ]);
    return c.json({ ...lead, messages, followUps });
  })
  .post('/', validate('json', leadInput), async (c) => {
    return c.json(await leadRepository(c.var.db).create(c.req.valid('json')), 201);
  })
  .put('/:id', idParam, validate('json', leadInput), async (c) => {
    const row = await leadRepository(c.var.db).update(c.req.valid('param').id, c.req.valid('json'));
    if (!row) throw notFound('Lead');
    return c.json(row);
  })
  .patch('/:id/stage', idParam, validate('json', leadStageInput), async (c) => {
    const row = await leadRepository(c.var.db).updateStage(c.req.valid('param').id, c.req.valid('json').stageId);
    if (!row) throw notFound('Lead');
    return c.json(row);
  })
  .delete('/:id', idParam, async (c) => {
    const row = await leadRepository(c.var.db).remove(c.req.valid('param').id);
    if (!row) throw notFound('Lead');
    return c.body(null, 204);
  })
  // Mensajes de un lead
  .get('/:id/messages', idParam, async (c) => {
    return c.json(await messageRepository(c.var.db).listForLead(c.req.valid('param').id));
  })
  .post('/:id/messages', idParam, validate('json', messageInput), async (c) => {
    const leadId = c.req.valid('param').id;
    if (!(await leadRepository(c.var.db).get(leadId))) throw notFound('Lead');
    return c.json(await messageRepository(c.var.db).create({ ...c.req.valid('json'), leadId }), 201);
  })
  // Seguimientos de un lead
  .get('/:id/follow-ups', idParam, async (c) => {
    return c.json(await followUpRepository(c.var.db).listForLead(c.req.valid('param').id));
  })
  .post('/:id/follow-ups', idParam, validate('json', followUpInput), async (c) => {
    const leadId = c.req.valid('param').id;
    if (!(await leadRepository(c.var.db).get(leadId))) throw notFound('Lead');
    return c.json(await followUpRepository(c.var.db).create({ ...c.req.valid('json'), leadId }), 201);
  });

export const messageRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json(await messageRepository(c.var.db).recent(100)))
  .get('/:id', idParam, async (c) => {
    const row = await messageRepository(c.var.db).get(c.req.valid('param').id);
    if (!row) throw notFound('Mensaje');
    return c.json(row);
  })
  .put('/:id', idParam, validate('json', messageInput), async (c) => {
    const row = await messageRepository(c.var.db).update(c.req.valid('param').id, c.req.valid('json'));
    if (!row) throw notFound('Mensaje');
    return c.json(row);
  })
  .delete('/:id', idParam, async (c) => {
    const row = await messageRepository(c.var.db).remove(c.req.valid('param').id);
    if (!row) throw notFound('Mensaje');
    return c.body(null, 204);
  });

export const followUpRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json(await followUpRepository(c.var.db).listPending()))
  .get('/:id', idParam, async (c) => {
    const row = await followUpRepository(c.var.db).get(c.req.valid('param').id);
    if (!row) throw notFound('Seguimiento');
    return c.json(row);
  })
  .put('/:id', idParam, validate('json', followUpInput), async (c) => {
    const row = await followUpRepository(c.var.db).update(c.req.valid('param').id, c.req.valid('json'));
    if (!row) throw notFound('Seguimiento');
    return c.json(row);
  })
  .delete('/:id', idParam, async (c) => {
    const row = await followUpRepository(c.var.db).remove(c.req.valid('param').id);
    if (!row) throw notFound('Seguimiento');
    return c.body(null, 204);
  });
