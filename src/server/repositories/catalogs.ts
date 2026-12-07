import { asc, count, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { channels, contactTypes, leads, messages } from '../db/schema';
import type { CatalogInput } from '../../lib/validation';
import { nowUtc } from './shared';

/**
 * Los catálogos «tipo de contacto» y «canal» tienen la misma forma (nombre y descripción),
 * así que comparten el repositorio.
 */
const tables = {
  'contact-types': { table: contactTypes, leadColumn: leads.contactTypeId },
  channels: { table: channels, leadColumn: leads.channelId },
} as const;

export type CatalogKey = keyof typeof tables;
export const CATALOG_KEYS = Object.keys(tables) as CatalogKey[];

export function catalogRepository(db: Db, key: CatalogKey) {
  const { table, leadColumn } = tables[key];

  return {
    list() {
      return db.select().from(table).orderBy(asc(table.name));
    },

    /** Lista con el número de leads (y de mensajes, en canales) que usa cada elemento. */
    async listWithUsage() {
      const rows = await db
        .select({ id: table.id, name: table.name, description: table.description, leadCount: count(leads.id) })
        .from(table)
        .leftJoin(leads, eq(leadColumn, table.id))
        .groupBy(table.id)
        .orderBy(asc(table.name));

      if (key !== 'channels') return rows.map((r) => ({ ...r, messageCount: 0 }));

      const messageCounts = await db
        .select({ channelId: messages.channelId, total: count() })
        .from(messages)
        .groupBy(messages.channelId);
      const byChannel = new Map(messageCounts.map((m) => [m.channelId, m.total]));
      return rows.map((r) => ({ ...r, messageCount: byChannel.get(r.id) ?? 0 }));
    },

    async get(id: number) {
      const [row] = await db.select().from(table).where(eq(table.id, id));
      return row ?? null;
    },

    async create(input: CatalogInput) {
      const [row] = await db.insert(table).values(input).returning();
      return row;
    },

    async update(id: number, input: CatalogInput) {
      const [row] = await db
        .update(table)
        .set({ ...input, updatedAt: nowUtc })
        .where(eq(table.id, id))
        .returning();
      return row ?? null;
    },

    async remove(id: number) {
      const [row] = await db.delete(table).where(eq(table.id, id)).returning({ id: table.id });
      return row ?? null;
    },
  };
}
