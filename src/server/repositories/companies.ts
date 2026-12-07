import { asc, count, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { companies, leads } from '../db/schema';
import type { CompanyInput } from '../../lib/validation';
import { nowUtc } from './shared';

export function companyRepository(db: Db) {
  return {
    list() {
      return db.select().from(companies).orderBy(asc(companies.name));
    },

    listWithUsage() {
      return db
        .select({
          id: companies.id,
          name: companies.name,
          website: companies.website,
          linkedinUrl: companies.linkedinUrl,
          leadCount: count(leads.id),
        })
        .from(companies)
        .leftJoin(leads, eq(leads.companyId, companies.id))
        .groupBy(companies.id)
        .orderBy(asc(companies.name));
    },

    async get(id: number) {
      const [row] = await db.select().from(companies).where(eq(companies.id, id));
      return row ?? null;
    },

    async create(input: CompanyInput) {
      const [row] = await db.insert(companies).values(input).returning();
      return row;
    },

    async update(id: number, input: CompanyInput) {
      const [row] = await db
        .update(companies)
        .set({ ...input, updatedAt: nowUtc })
        .where(eq(companies.id, id))
        .returning();
      return row ?? null;
    },

    /** Al borrar una agencia, sus contactos se quedan sin agencia (ON DELETE SET NULL). */
    async remove(id: number) {
      const [row] = await db.delete(companies).where(eq(companies.id, id)).returning({ id: companies.id });
      return row ?? null;
    },
  };
}
