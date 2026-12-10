import { z } from 'zod';

const requiredText = (max: number) =>
  z.string({ error: 'Este campo es obligatorio.' }).trim().min(1, 'Este campo es obligatorio.').max(max);

/** Texto opcional: una cadena vacía se guarda como NULL. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const optionalUrl = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v : null))
  .pipe(z.url({ protocol: /^https?$/, error: 'Escribe una URL completa (https://...).' }).nullable());

const id = z.coerce.number({ error: 'Elige una opción.' }).int().positive('Elige una opción.');

const optionalId = z
  .union([z.coerce.number().int().positive(), z.literal(''), z.null()])
  .optional()
  .transform((v) => (typeof v === 'number' ? v : null));

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida (AAAA-MM-DD).');
const dateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Fecha y hora no válidas.');

export const catalogInput = z.object({
  name: requiredText(80),
  description: optionalText(300),
});

export const stageInput = z.object({
  name: requiredText(80),
  position: z.coerce.number().int().min(0).max(1000).default(0),
  isClosed: z.coerce.boolean().default(false),
});

export const companyInput = z.object({
  name: requiredText(120),
  website: optionalUrl,
  linkedinUrl: optionalUrl,
  notes: optionalText(2000),
});

export const leadInput = z.object({
  fullName: requiredText(120),
  headline: optionalText(200),
  profileUrl: optionalUrl,
  location: optionalText(120),
  notes: optionalText(4000),
  contactTypeId: id,
  companyId: optionalId,
  channelId: id,
  stageId: id,
});

export const leadStageInput = z.object({ stageId: id });

export const messageInput = z.object({
  channelId: id,
  direction: z.enum(['sent', 'received'], { error: 'Indica si lo enviaste o lo recibiste.' }),
  sentAt: dateTime,
  content: requiredText(8000),
  templateId: optionalId,
});

export const templateInput = z.object({
  name: requiredText(80),
  content: requiredText(8000),
  channelId: optionalId,
});

export const renderTemplateInput = z.object({ leadId: id });

export const EXPORT_ENTITIES = ['leads', 'messages', 'follow-ups', 'companies', 'templates'] as const;
export type ExportEntity = (typeof EXPORT_ENTITIES)[number];

/** Importación de leads: el CSV va como texto (el navegador ya lo ha decodificado). */
export const importLeadsInput = z.object({
  csv: z.string().min(1, 'El archivo está vacío.').max(1_000_000, 'El archivo supera 1 MB: divídelo en varios.'),
  dryRun: z.boolean().default(true),
  createMissingCatalogs: z.boolean().default(false),
});

export const followUpInput = z.object({
  dueDate: date,
  description: requiredText(500),
  completed: z.coerce.boolean().default(false),
});

export const leadFilters = z.object({
  q: z.string().trim().optional(),
  stageId: optionalId,
  contactTypeId: optionalId,
  channelId: optionalId,
  companyId: optionalId,
});

export const TOKEN_EXPIRATIONS = {
  never: null,
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '365d': 365,
} as const;

export const mcpTokenInput = z.object({
  name: requiredText(80),
  expiresIn: z.enum(Object.keys(TOKEN_EXPIRATIONS) as [keyof typeof TOKEN_EXPIRATIONS, ...(keyof typeof TOKEN_EXPIRATIONS)[]], {
    error: 'Elige cuándo caduca.',
  }),
});

export const staleQuery = z.object({ days: z.coerce.number().int().min(1).max(365).default(7) });

export type CatalogInput = z.infer<typeof catalogInput>;
export type StageInput = z.infer<typeof stageInput>;
export type CompanyInput = z.infer<typeof companyInput>;
export type LeadInput = z.infer<typeof leadInput>;
export type MessageInput = z.infer<typeof messageInput>;
export type TemplateInput = z.infer<typeof templateInput>;
export type ImportLeadsInput = z.infer<typeof importLeadsInput>;
export type FollowUpInput = z.infer<typeof followUpInput>;
export type LeadFilters = z.infer<typeof leadFilters>;
