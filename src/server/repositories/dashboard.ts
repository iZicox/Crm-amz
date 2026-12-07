import { asc, count, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { leads, messages, stages } from '../db/schema';

export function dashboardRepository(db: Db) {
  return {
    async summary() {
      const [byStage, [totals], [weekly]] = await Promise.all([
        db
          .select({ id: stages.id, name: stages.name, isClosed: stages.isClosed, total: count(leads.id) })
          .from(stages)
          .leftJoin(leads, eq(leads.stageId, stages.id))
          .groupBy(stages.id)
          .orderBy(asc(stages.position), asc(stages.name)),
        db
          .select({
            leads: sql<number>`(select count(*) from ${leads})`,
            contacted: sql<number>`(select count(distinct ${messages.leadId}) from ${messages} where ${messages.direction} = 'sent')`,
            replied: sql<number>`(select count(distinct ${messages.leadId}) from ${messages} where ${messages.direction} = 'received')`,
          })
          .from(sql`(select 1)`),
        db
          .select({
            sent: sql<number>`coalesce(sum(case when ${messages.direction} = 'sent' then 1 else 0 end), 0)`,
            received: sql<number>`coalesce(sum(case when ${messages.direction} = 'received' then 1 else 0 end), 0)`,
          })
          .from(messages)
          .where(sql`date(${messages.sentAt}) >= date('now', '-6 days')`),
      ]);

      return { byStage, totals, weekly };
    },
  };
}
