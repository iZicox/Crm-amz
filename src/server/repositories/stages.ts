import { asc, count, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { leads, stages } from '../db/schema';
import type { StageInput } from '../../lib/validation';
import { nowUtc } from './shared';

export function stageRepository(db: Db) {
  return {
    list() {
      return db.select().from(stages).orderBy(asc(stages.position), asc(stages.name));
    },

    listWithUsage() {
      return db
        .select({
          id: stages.id,
          name: stages.name,
          position: stages.position,
          isClosed: stages.isClosed,
          leadCount: count(leads.id),
        })
        .from(stages)
        .leftJoin(leads, eq(leads.stageId, stages.id))
        .groupBy(stages.id)
        .orderBy(asc(stages.position), asc(stages.name));
    },

    async get(id: number) {
      const [row] = await db.select().from(stages).where(eq(stages.id, id));
      return row ?? null;
    },

    async create(input: StageInput) {
      const [row] = await db.insert(stages).values(input).returning();
      return row;
    },

    async update(id: number, input: StageInput) {
      const [row] = await db
        .update(stages)
        .set({ ...input, updatedAt: nowUtc })
        .where(eq(stages.id, id))
        .returning();
      return row ?? null;
    },

    async remove(id: number) {
      const [row] = await db.delete(stages).where(eq(stages.id, id)).returning({ id: stages.id });
      return row ?? null;
    },
  };
}
