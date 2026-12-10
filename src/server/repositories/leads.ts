import { and, asc, desc, eq, isNull, like, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client';
import { channels, companies, contactTypes, followUps, leads, messageTemplates, messages, stages } from '../db/schema';
import type { LeadFilters, LeadInput } from '../../lib/validation';
import { nowUtc } from './shared';

/** Fecha del último mensaje y del próximo seguimiento pendiente: se calculan, no se guardan. */
const lastMessageAt = sql<string | null>`(select max(${messages.sentAt}) from ${messages} where ${messages.leadId} = ${leads.id})`;
const lastMessageDirection = sql<'sent' | 'received' | null>`(select ${messages.direction} from ${messages} where ${messages.leadId} = ${leads.id} order by ${messages.sentAt} desc, ${messages.id} desc limit 1)`;
const nextFollowUpAt = sql<string | null>`(select min(${followUps.dueDate}) from ${followUps} where ${followUps.leadId} = ${leads.id} and ${followUps.completedAt} is null)`;

const leadSummaryColumns = {
  id: leads.id,
  fullName: leads.fullName,
  headline: leads.headline,
  profileUrl: leads.profileUrl,
  location: leads.location,
  notes: leads.notes,
  contactTypeId: leads.contactTypeId,
  contactTypeName: contactTypes.name,
  companyId: leads.companyId,
  companyName: companies.name,
  channelId: leads.channelId,
  channelName: channels.name,
  stageId: leads.stageId,
  stageName: stages.name,
  stageIsClosed: stages.isClosed,
  createdAt: leads.createdAt,
  updatedAt: leads.updatedAt,
  lastMessageAt,
  lastMessageDirection,
  nextFollowUpAt,
};

export type LeadSummary = Awaited<ReturnType<ReturnType<typeof leadRepository>['list']>>[number];

export function leadRepository(db: Db) {
  const baseQuery = () =>
    db
      .select(leadSummaryColumns)
      .from(leads)
      .innerJoin(contactTypes, eq(leads.contactTypeId, contactTypes.id))
      .innerJoin(channels, eq(leads.channelId, channels.id))
      .innerJoin(stages, eq(leads.stageId, stages.id))
      .leftJoin(companies, eq(leads.companyId, companies.id));

  return {
    list(filters: Partial<LeadFilters> = {}) {
      const conditions: SQL[] = [];
      if (filters.q) {
        const pattern = `%${filters.q}%`;
        conditions.push(
          or(
            like(leads.fullName, pattern),
            like(leads.headline, pattern),
            like(companies.name, pattern),
            like(leads.notes, pattern),
          )!,
        );
      }
      if (filters.stageId) conditions.push(eq(leads.stageId, filters.stageId));
      if (filters.contactTypeId) conditions.push(eq(leads.contactTypeId, filters.contactTypeId));
      if (filters.channelId) conditions.push(eq(leads.channelId, filters.channelId));
      if (filters.companyId) conditions.push(eq(leads.companyId, filters.companyId));

      return baseQuery()
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(asc(stages.position), desc(leads.updatedAt));
    },

    async get(id: number) {
      const [row] = await baseQuery().where(eq(leads.id, id));
      return row ?? null;
    },

    async create(input: LeadInput) {
      const [row] = await db.insert(leads).values(input).returning();
      return row;
    },

    async update(id: number, input: LeadInput) {
      const [row] = await db
        .update(leads)
        .set({ ...input, updatedAt: nowUtc })
        .where(eq(leads.id, id))
        .returning();
      return row ?? null;
    },

    async updateStage(id: number, stageId: number) {
      const [row] = await db
        .update(leads)
        .set({ stageId, updatedAt: nowUtc })
        .where(eq(leads.id, id))
        .returning();
      return row ?? null;
    },

    /** Borra el lead y, en cascada, sus mensajes y seguimientos. */
    async remove(id: number) {
      const [row] = await db.delete(leads).where(eq(leads.id, id)).returning({ id: leads.id });
      return row ?? null;
    },

    /** Leads abiertos que llevan `days` días o más sin ningún mensaje (o que nunca han tenido uno). */
    stale(days: number) {
      const limit = sql`date('now', ${`-${days} days`})`;
      return baseQuery()
        .where(
          and(
            eq(stages.isClosed, false),
            or(sql`${lastMessageAt} is null`, sql`date(${lastMessageAt}) <= ${limit}`),
            sql`${nextFollowUpAt} is null`,
          ),
        )
        .orderBy(asc(stages.position), asc(leads.createdAt));
    },
  };
}

export function messageRepository(db: Db) {
  return {
    listForLead(leadId: number) {
      return db
        .select({
          id: messages.id,
          leadId: messages.leadId,
          channelId: messages.channelId,
          channelName: channels.name,
          direction: messages.direction,
          sentAt: messages.sentAt,
          content: messages.content,
          templateId: messages.templateId,
          templateName: messageTemplates.name,
        })
        .from(messages)
        .innerJoin(channels, eq(messages.channelId, channels.id))
        .leftJoin(messageTemplates, eq(messages.templateId, messageTemplates.id))
        .where(eq(messages.leadId, leadId))
        .orderBy(desc(messages.sentAt), desc(messages.id));
    },

    recent(limit: number) {
      return db
        .select({
          id: messages.id,
          leadId: messages.leadId,
          leadName: leads.fullName,
          channelName: channels.name,
          direction: messages.direction,
          sentAt: messages.sentAt,
          content: messages.content,
        })
        .from(messages)
        .innerJoin(leads, eq(messages.leadId, leads.id))
        .innerJoin(channels, eq(messages.channelId, channels.id))
        .orderBy(desc(messages.sentAt), desc(messages.id))
        .limit(limit);
    },

    /** Todos los mensajes con los nombres de lead, canal y plantilla (para exportar). */
    listAll() {
      return db
        .select({
          id: messages.id,
          leadId: messages.leadId,
          leadName: leads.fullName,
          leadProfileUrl: leads.profileUrl,
          channelName: channels.name,
          direction: messages.direction,
          sentAt: messages.sentAt,
          content: messages.content,
          templateName: messageTemplates.name,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .innerJoin(leads, eq(messages.leadId, leads.id))
        .innerJoin(channels, eq(messages.channelId, channels.id))
        .leftJoin(messageTemplates, eq(messages.templateId, messageTemplates.id))
        .orderBy(asc(leads.fullName), asc(messages.sentAt), asc(messages.id));
    },

    async get(id: number) {
      const [row] = await db.select().from(messages).where(eq(messages.id, id));
      return row ?? null;
    },

    async create(values: typeof messages.$inferInsert) {
      const [row] = await db.insert(messages).values(values).returning();
      return row;
    },

    async update(id: number, values: Omit<typeof messages.$inferInsert, 'leadId'>) {
      const [row] = await db
        .update(messages)
        .set({ ...values, updatedAt: nowUtc })
        .where(eq(messages.id, id))
        .returning();
      return row ?? null;
    },

    async remove(id: number) {
      const [row] = await db.delete(messages).where(eq(messages.id, id)).returning({ id: messages.id });
      return row ?? null;
    },
  };
}

export function followUpRepository(db: Db) {
  const columns = {
    id: followUps.id,
    leadId: followUps.leadId,
    leadName: leads.fullName,
    dueDate: followUps.dueDate,
    description: followUps.description,
    completedAt: followUps.completedAt,
  };

  return {
    listForLead(leadId: number) {
      return db
        .select(columns)
        .from(followUps)
        .innerJoin(leads, eq(followUps.leadId, leads.id))
        .where(eq(followUps.leadId, leadId))
        .orderBy(sql`${followUps.completedAt} is not null`, asc(followUps.dueDate));
    },

    listPending() {
      return db
        .select(columns)
        .from(followUps)
        .innerJoin(leads, eq(followUps.leadId, leads.id))
        .where(isNull(followUps.completedAt))
        .orderBy(asc(followUps.dueDate), asc(followUps.id));
    },

    /** Todos, pendientes y completados (para exportar). */
    listAll() {
      return db
        .select({ ...columns, leadProfileUrl: leads.profileUrl, createdAt: followUps.createdAt })
        .from(followUps)
        .innerJoin(leads, eq(followUps.leadId, leads.id))
        .orderBy(asc(followUps.dueDate), asc(followUps.id));
    },

    listCompleted(limit: number) {
      return db
        .select(columns)
        .from(followUps)
        .innerJoin(leads, eq(followUps.leadId, leads.id))
        .where(sql`${followUps.completedAt} is not null`)
        .orderBy(desc(followUps.completedAt))
        .limit(limit);
    },

    async get(id: number) {
      const [row] = await db.select().from(followUps).where(eq(followUps.id, id));
      return row ?? null;
    },

    async create(values: { leadId: number; dueDate: string; description: string; completed: boolean }) {
      const { completed, ...rest } = values;
      const [row] = await db
        .insert(followUps)
        .values({ ...rest, completedAt: completed ? nowUtc : null })
        .returning();
      return row;
    },

    async update(id: number, values: { dueDate: string; description: string; completed: boolean }) {
      const current = await this.get(id);
      if (!current) return null;
      const { completed, ...rest } = values;
      // Se conserva la fecha original de cierre si ya estaba completado.
      const completedAt = completed ? (current.completedAt ?? nowUtc) : null;
      const [row] = await db
        .update(followUps)
        .set({ ...rest, completedAt, updatedAt: nowUtc })
        .where(eq(followUps.id, id))
        .returning();
      return row ?? null;
    },

    async remove(id: number) {
      const [row] = await db.delete(followUps).where(eq(followUps.id, id)).returning({ id: followUps.id });
      return row ?? null;
    },
  };
}
