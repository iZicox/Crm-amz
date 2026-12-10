/**
 * Esquema de la base de datos (D1 / SQLite) en tercera forma normal.
 *
 * - 1FN: cada columna guarda un único valor atómico; no hay listas ni grupos repetidos
 *   (los mensajes y los seguimientos de un lead viven en sus propias tablas).
 * - 2FN: todas las claves primarias son simples (id), así que ningún atributo depende
 *   de solo una parte de la clave.
 * - 3FN: ningún atributo no clave depende de otro atributo no clave. Los datos de los
 *   catálogos (tipo de contacto, canal, etapa) y de las agencias se guardan una sola vez
 *   en su tabla y los leads solo llevan su clave ajena. Tampoco se guardan datos
 *   derivados: la fecha del último mensaje o el número de mensajes se calculan con
 *   consultas en lugar de copiarse en la tabla de leads.
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const timestamps = {
  createdAt: text('created_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))`),
};

/** Tipo de contacto: qué papel tiene la persona (p. ej. responsable de agencia, gestor autónomo). */
export const contactTypes = sqliteTable('contact_types', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  description: text('description'),
  ...timestamps,
});

/** Canal por el que llega o se habla con el contacto (LinkedIn, comunidad del curso...). */
export const channels = sqliteTable('channels', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  description: text('description'),
  ...timestamps,
});

/** Etapa del embudo de seguimiento. `isClosed` marca las etapas finales. */
export const stages = sqliteTable('stages', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  position: integer('position').notNull().default(0),
  isClosed: integer('is_closed', { mode: 'boolean' }).notNull().default(false),
  ...timestamps,
});

/** Agencia o empresa a la que pertenece un contacto. Un gestor autónomo no tiene ninguna. */
export const companies = sqliteTable('companies', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  website: text('website'),
  linkedinUrl: text('linkedin_url'),
  notes: text('notes'),
  ...timestamps,
});

/** Posible colaborador (lead). */
export const leads = sqliteTable(
  'leads',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    fullName: text('full_name').notNull(),
    headline: text('headline'),
    profileUrl: text('profile_url').unique(),
    location: text('location'),
    notes: text('notes'),
    contactTypeId: integer('contact_type_id')
      .notNull()
      .references(() => contactTypes.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    companyId: integer('company_id').references(() => companies.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    channelId: integer('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    stageId: integer('stage_id')
      .notNull()
      .references(() => stages.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    ...timestamps,
  },
  (t) => [
    index('leads_contact_type_idx').on(t.contactTypeId),
    index('leads_company_idx').on(t.companyId),
    index('leads_channel_idx').on(t.channelId),
    index('leads_stage_idx').on(t.stageId),
  ],
);

/**
 * Plantilla de mensaje reutilizable. El texto puede llevar marcadores como {nombre_pila} o
 * {agencia} que se rellenan con los datos del lead al usarla (ver src/lib/templates.ts).
 * `channelId` es opcional: indica para qué canal está pensada (p. ej. invitación de LinkedIn).
 */
export const messageTemplates = sqliteTable(
  'message_templates',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull().unique(),
    content: text('content').notNull(),
    channelId: integer('channel_id').references(() => channels.id, { onDelete: 'set null', onUpdate: 'cascade' }),
    ...timestamps,
  },
  (t) => [index('message_templates_channel_idx').on(t.channelId)],
);

export const MESSAGE_DIRECTIONS = ['sent', 'received'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

/** Cada mensaje enviado o recibido con un lead. */
export const messages = sqliteTable(
  'messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    leadId: integer('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    channelId: integer('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    direction: text('direction', { enum: MESSAGE_DIRECTIONS }).notNull(),
    sentAt: text('sent_at').notNull(),
    content: text('content').notNull(),
    /**
     * Plantilla en la que se basó el mensaje (opcional). El texto final se guarda en `content`
     * porque es distinto del de la plantilla (marcadores rellenados y retoques): no es un dato repetido.
     */
    templateId: integer('template_id').references(() => messageTemplates.id, { onDelete: 'set null', onUpdate: 'cascade' }),
    ...timestamps,
  },
  (t) => [
    index('messages_lead_idx').on(t.leadId, t.sentAt),
    index('messages_channel_idx').on(t.channelId),
    index('messages_template_idx').on(t.templateId),
    check('messages_direction_check', sql`${t.direction} in ('sent', 'received')`),
  ],
);

/** Próximas acciones pendientes con un lead (escribir de nuevo, preparar una llamada...). */
export const followUps = sqliteTable(
  'follow_ups',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    leadId: integer('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    dueDate: text('due_date').notNull(),
    description: text('description').notNull(),
    completedAt: text('completed_at'),
    ...timestamps,
  },
  (t) => [index('follow_ups_lead_idx').on(t.leadId), index('follow_ups_due_idx').on(t.dueDate)],
);

/**
 * Tokens de acceso al servidor MCP. El token en claro se muestra una sola vez al crearlo y
 * NO se guarda: solo se conserva su huella SHA-256 (suficiente para comprobarlo) y un prefijo
 * corto para reconocerlo en la lista. Con 256 bits aleatorios, la huella no permite recuperarlo.
 */
export const mcpTokens = sqliteTable('mcp_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  tokenPrefix: text('token_prefix').notNull(),
  /** NULL = sin expiración. */
  expiresAt: text('expires_at'),
  lastUsedAt: text('last_used_at'),
  createdAt: timestamps.createdAt,
});

export type McpToken = typeof mcpTokens.$inferSelect;
export type MessageTemplate = typeof messageTemplates.$inferSelect;
export type ContactType = typeof contactTypes.$inferSelect;
export type Channel = typeof channels.$inferSelect;
export type Stage = typeof stages.$inferSelect;
export type Company = typeof companies.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type FollowUp = typeof followUps.$inferSelect;
