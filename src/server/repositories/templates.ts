import { asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { channels, messageTemplates, messages } from '../db/schema';
import type { TemplateInput } from '../../lib/validation';
import { nowUtc } from './shared';

/**
 * Estadísticas calculadas (no se guardan, para no tener datos derivados):
 * - uses: mensajes registrados con la plantilla.
 * - leadsContacted: leads distintos a los que se les envió.
 * - leadsReplied: de esos, cuántos escribieron después de recibirla.
 */
const stats = {
  uses: sql<number>`(select count(*) from ${messages} where ${messages.templateId} = ${messageTemplates.id})`,
  leadsContacted: sql<number>`(select count(distinct ${messages.leadId}) from ${messages} where ${messages.templateId} = ${messageTemplates.id} and ${messages.direction} = 'sent')`,
  leadsReplied: sql<number>`(select count(distinct ${messages.leadId}) from ${messages} where ${messages.templateId} = ${messageTemplates.id} and ${messages.direction} = 'sent' and exists (select 1 from messages as replies where replies.lead_id = ${messages.leadId} and replies.direction = 'received' and replies.sent_at > ${messages.sentAt}))`,
};

const columns = {
  id: messageTemplates.id,
  name: messageTemplates.name,
  content: messageTemplates.content,
  channelId: messageTemplates.channelId,
  channelName: channels.name,
  createdAt: messageTemplates.createdAt,
  updatedAt: messageTemplates.updatedAt,
};

export type TemplateWithStats = Awaited<ReturnType<ReturnType<typeof templateRepository>['list']>>[number];

export function templateRepository(db: Db) {
  const base = () =>
    db
      .select({ ...columns, ...stats })
      .from(messageTemplates)
      .leftJoin(channels, eq(messageTemplates.channelId, channels.id));

  return {
    list() {
      return base().orderBy(asc(messageTemplates.name));
    },

    async get(id: number) {
      const [row] = await base().where(eq(messageTemplates.id, id));
      return row ?? null;
    },

    async create(input: TemplateInput) {
      const [row] = await db.insert(messageTemplates).values(input).returning();
      return row;
    },

    async update(id: number, input: TemplateInput) {
      const [row] = await db
        .update(messageTemplates)
        .set({ ...input, updatedAt: nowUtc })
        .where(eq(messageTemplates.id, id))
        .returning();
      return row ?? null;
    },

    /** Los mensajes que la usaron se conservan; solo pierden la referencia (ON DELETE SET NULL). */
    async remove(id: number) {
      const [row] = await db.delete(messageTemplates).where(eq(messageTemplates.id, id)).returning({ id: messageTemplates.id });
      return row ?? null;
    },
  };
}
