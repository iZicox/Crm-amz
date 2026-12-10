/**
 * Servidor MCP del CRM, expuesto en /mcp.
 *
 * Regla de diseño: este módulo NO accede a la base de datos ni a los repositorios.
 * Cada herramienta llama a la API REST de Hono (`api.request`, dentro del mismo Worker),
 * así que reutiliza su validación, sus reglas de integridad y sus mensajes de error.
 *
 * Hay herramientas de lectura, creación, edición y borrado. El MCP no puede gestionar sus propios
 * tokens: eso solo se hace desde la web.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { api } from './app';
import { nowLocal } from '../lib/format';
import { PLACEHOLDERS } from '../lib/templates';
import { EXPORT_ENTITIES } from '../lib/validation';

type Json = Record<string, unknown>;
type ApiResult = { ok: true; data: unknown } | { ok: false; status: number; message: string };

/** Llama a la API del CRM como lo haría un cliente HTTP, sin salir del Worker. */
async function callApi(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: Json): Promise<ApiResult> {
  const response = await api.request(path, {
    method,
    headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (response.ok) return { ok: true, data: payload };
  const error = payload as { error?: string; fields?: Record<string, string> } | null;
  const fields = error?.fields ? ` Campos: ${JSON.stringify(error.fields)}` : '';
  return { ok: false, status: response.status, message: `${error?.error ?? 'Error desconocido.'}${fields}` };
}

/** Igual que callApi, pero para respuestas de texto (CSV). */
async function callApiText(path: string): Promise<{ ok: true; text: string } | { ok: false; status: number; message: string }> {
  const response = await api.request(path, { headers: { accept: 'text/csv, application/json' } });
  if (response.ok) return { ok: true, text: await response.text() };
  const error = (await response.json().catch(() => null)) as { error?: string } | null;
  return { ok: false, status: response.status, message: error?.error ?? 'Error desconocido.' };
}

function toResult(result: ApiResult): CallToolResult {
  if (!result.ok) {
    return { isError: true, content: [{ type: 'text', text: `Error ${result.status}: ${result.message}` }] };
  }
  return { content: [{ type: 'text', text: JSON.stringify(result.data) }] };
}

/** Borrado por la API; si una regla de integridad lo impide, devuelve su mensaje. */
async function removeResource(path: string, id: number, done: string): Promise<CallToolResult> {
  const result = await callApi('DELETE', `${path}/${id}`);
  return result.ok ? toResult({ ok: true, data: { deleted: true, id, message: done } }) : toResult(result);
}

function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

/**
 * Edición parcial: lee el registro por la API, aplica solo los campos recibidos y lo guarda.
 * Un campo `undefined` se conserva; `null` borra los campos opcionales.
 */
async function patchResource(
  basePath: string,
  id: number,
  changes: Json,
  pick: (current: Json) => Json,
): Promise<CallToolResult> {
  const current = await callApi('GET', `${basePath}/${id}`);
  if (!current.ok) return toResult(current);
  const merged = pick(current.data as Json);
  for (const [key, value] of Object.entries(changes)) {
    if (value !== undefined) merged[key] = value;
  }
  return toResult(await callApi('PUT', `${basePath}/${id}`, merged));
}

const id = z.number().int().positive();
const text = (max: number) => z.string().max(max);
const dateTime = z.string().describe('Fecha y hora local, formato AAAA-MM-DDTHH:mm (por ejemplo 2026-12-08T10:30).');
const date = z.string().describe('Fecha, formato AAAA-MM-DD.');

const catalogKind = z
  .enum(['contact-types', 'channels'])
  .describe('«contact-types» = tipos de contacto (responsable de agencia, gestor autónomo...); «channels» = canales (LinkedIn, comunidad del curso...).');

const read = { readOnlyHint: true, openWorldHint: false } as const;
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
const edit = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const destroy = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const;

const leadFields = {
  fullName: text(120).describe('Nombre completo.'),
  headline: text(200).nullable().describe('Cargo o titular. null para vaciarlo.'),
  profileUrl: z.url().nullable().describe('URL del perfil (única entre leads). null para vaciarla.'),
  location: text(120).nullable(),
  notes: text(4000).nullable(),
  contactTypeId: id.describe('Id del tipo de contacto (ver crm_list_options).'),
  companyId: id.nullable().describe('Id de la agencia, o null si es autónomo.'),
  channelId: id.describe('Id del canal de origen.'),
  stageId: id.describe('Id de la etapa del embudo.'),
};

/** Crea un servidor MCP nuevo con todas las herramientas del CRM. */
export function createCrmMcpServer(): McpServer {
  const server = new McpServer(
    { name: 'crm-amz', version: '1.0.0' },
    {
      instructions:
        'CRM personal de un gestor de cuentas de Amazon que contacta agencias y gestores autónomos (LinkedIn y comunidad de un curso). ' +
        'Llama primero a crm_list_options para conocer los ids de tipos, canales, etapas y agencias. ' +
        'Las ediciones son parciales: solo se cambian los campos enviados; null vacía un campo opcional. ' +
        'Para escribir a un lead con una plantilla: crm_render_message_template y, cuando el usuario lo envíe, crm_create_message con su templateId. ' +
        'crm_import_leads_csv revisa por defecto (dryRun) y no guarda nada hasta que se llama con dryRun=false. ' +
        'Las herramientas crm_delete_* borran de forma permanente y no se pueden deshacer: úsalas solo si el usuario lo pide de forma explícita.',
    },
  );

  // ───────── Resumen y opciones ─────────
  server.registerTool(
    'crm_get_dashboard',
    {
      title: 'Resumen del CRM',
      description: 'Totales (leads, contactados, que han respondido), mensajes de los últimos 7 días y número de leads por etapa.',
      annotations: read,
    },
    async () => toResult(await callApi('GET', '/dashboard')),
  );

  server.registerTool(
    'crm_list_options',
    {
      title: 'Listar opciones (ids)',
      description: 'Devuelve tipos de contacto, canales, etapas y agencias con sus ids. Úsala antes de crear o editar leads.',
      annotations: read,
    },
    async () => {
      const [contactTypes, channels, stages, companies] = await Promise.all([
        callApi('GET', '/contact-types'),
        callApi('GET', '/channels'),
        callApi('GET', '/stages'),
        callApi('GET', '/companies'),
      ]);
      for (const r of [contactTypes, channels, stages, companies]) if (!r.ok) return toResult(r);
      const data = (r: ApiResult) => (r.ok ? r.data : null);
      return toResult({ ok: true, data: { contactTypes: data(contactTypes), channels: data(channels), stages: data(stages), companies: data(companies) } });
    },
  );

  // ───────── Tipos de contacto y canales ─────────
  server.registerTool(
    'crm_list_catalog',
    {
      title: 'Listar tipos de contacto o canales',
      description: 'Lista con el número de leads (y mensajes, en canales) que usa cada elemento.',
      inputSchema: { catalog: catalogKind },
      annotations: read,
    },
    async ({ catalog }) => toResult(await callApi('GET', `/${catalog}`)),
  );

  server.registerTool(
    'crm_create_catalog_item',
    {
      title: 'Crear tipo de contacto o canal',
      description: 'Crea un elemento nuevo. El nombre debe ser único.',
      inputSchema: { catalog: catalogKind, name: text(80), description: text(300).nullable().optional() },
      annotations: write,
    },
    async ({ catalog, name, description }) =>
      toResult(await callApi('POST', `/${catalog}`, { name, description: description ?? null })),
  );

  server.registerTool(
    'crm_update_catalog_item',
    {
      title: 'Editar tipo de contacto o canal',
      description: 'Cambia el nombre y/o la descripción. Solo se modifican los campos enviados.',
      inputSchema: { catalog: catalogKind, id, name: text(80).optional(), description: text(300).nullable().optional() },
      annotations: edit,
    },
    async ({ catalog, id, name, description }) =>
      patchResource(`/${catalog}`, id, { name, description }, (c) => ({ name: c.name, description: c.description })),
  );

  // ───────── Etapas ─────────
  server.registerTool(
    'crm_list_stages',
    {
      title: 'Listar etapas del embudo',
      description: 'Etapas en orden, con el número de leads de cada una. «isClosed» marca las etapas finales (por ejemplo Colaborando o Descartado).',
      annotations: read,
    },
    async () => toResult(await callApi('GET', '/stages')),
  );

  server.registerTool(
    'crm_create_stage',
    {
      title: 'Crear etapa',
      description: 'Crea una etapa del embudo. El nombre debe ser único.',
      inputSchema: {
        name: text(80),
        position: z.number().int().min(0).max(1000).optional().describe('Orden en el embudo (por defecto 0).'),
        isClosed: z.boolean().optional().describe('true si es una etapa final.'),
      },
      annotations: write,
    },
    async ({ name, position, isClosed }) =>
      toResult(await callApi('POST', '/stages', { name, position: position ?? 0, isClosed: isClosed ?? false })),
  );

  server.registerTool(
    'crm_update_stage',
    {
      title: 'Editar etapa',
      description: 'Cambia nombre, orden o si es final. Solo se modifican los campos enviados.',
      inputSchema: {
        id,
        name: text(80).optional(),
        position: z.number().int().min(0).max(1000).optional(),
        isClosed: z.boolean().optional(),
      },
      annotations: edit,
    },
    async ({ id, name, position, isClosed }) =>
      patchResource('/stages', id, { name, position, isClosed }, (c) => ({ name: c.name, position: c.position, isClosed: c.isClosed })),
  );

  // ───────── Agencias ─────────
  server.registerTool(
    'crm_list_companies',
    { title: 'Listar agencias', description: 'Agencias con el número de contactos de cada una.', annotations: read },
    async () => toResult(await callApi('GET', '/companies')),
  );

  server.registerTool(
    'crm_get_company',
    { title: 'Ver agencia', inputSchema: { id }, annotations: read },
    async ({ id }) => toResult(await callApi('GET', `/companies/${id}`)),
  );

  server.registerTool(
    'crm_create_company',
    {
      title: 'Crear agencia',
      description: 'Crea una agencia. El nombre debe ser único. Las URL deben empezar por http:// o https://.',
      inputSchema: {
        name: text(120),
        website: z.url().nullable().optional(),
        linkedinUrl: z.url().nullable().optional(),
        notes: text(2000).nullable().optional(),
      },
      annotations: write,
    },
    async ({ name, website, linkedinUrl, notes }) =>
      toResult(await callApi('POST', '/companies', { name, website: website ?? null, linkedinUrl: linkedinUrl ?? null, notes: notes ?? null })),
  );

  server.registerTool(
    'crm_update_company',
    {
      title: 'Editar agencia',
      description: 'Solo se modifican los campos enviados; null vacía un campo opcional.',
      inputSchema: {
        id,
        name: text(120).optional(),
        website: z.url().nullable().optional(),
        linkedinUrl: z.url().nullable().optional(),
        notes: text(2000).nullable().optional(),
      },
      annotations: edit,
    },
    async ({ id, name, website, linkedinUrl, notes }) =>
      patchResource('/companies', id, { name, website, linkedinUrl, notes }, (c) => ({
        name: c.name,
        website: c.website,
        linkedinUrl: c.linkedinUrl,
        notes: c.notes,
      })),
  );

  // ───────── Leads ─────────
  server.registerTool(
    'crm_list_leads',
    {
      title: 'Listar leads',
      description:
        'Lista leads con su tipo, agencia, canal, etapa, fecha y dirección del último mensaje y próximo seguimiento. ' +
        'Todos los filtros son opcionales y se combinan. «awaitingReply» deja solo los leads abiertos cuyo último mensaje es suyo (te toca responder).',
      inputSchema: {
        q: z.string().optional().describe('Texto a buscar en nombre, cargo, agencia y notas.'),
        stageId: id.optional(),
        contactTypeId: id.optional(),
        channelId: id.optional(),
        companyId: id.optional(),
        awaitingReply: z.boolean().optional(),
      },
      annotations: read,
    },
    async ({ awaitingReply, ...filters }) => {
      const result = await callApi('GET', `/leads${query(filters)}`);
      if (!result.ok || !awaitingReply) return toResult(result);
      const rows = (result.data as Array<{ lastMessageDirection: string | null; stageIsClosed: boolean }>).filter(
        (l) => l.lastMessageDirection === 'received' && !l.stageIsClosed,
      );
      return toResult({ ok: true, data: rows });
    },
  );

  server.registerTool(
    'crm_list_stale_leads',
    {
      title: 'Leads sin movimiento',
      description: 'Leads abiertos sin mensajes en los últimos N días (o sin ninguno) y sin seguimiento programado.',
      inputSchema: { days: z.number().int().min(1).max(365).optional().describe('Por defecto 7.') },
      annotations: read,
    },
    async ({ days }) => toResult(await callApi('GET', `/leads/stale${query({ days })}`)),
  );

  server.registerTool(
    'crm_get_lead',
    {
      title: 'Ver lead completo',
      description: 'Ficha del lead con sus notas, todos sus mensajes (del más reciente al más antiguo) y sus seguimientos.',
      inputSchema: { id },
      annotations: read,
    },
    async ({ id }) => toResult(await callApi('GET', `/leads/${id}`)),
  );

  server.registerTool(
    'crm_create_lead',
    {
      title: 'Crear lead',
      description:
        'Registra un posible colaborador. Obligatorios: fullName, contactTypeId, channelId y stageId (ids de crm_list_options). ' +
        'Si profileUrl ya existe en otro lead, falla.',
      inputSchema: {
        fullName: leadFields.fullName,
        contactTypeId: leadFields.contactTypeId,
        channelId: leadFields.channelId,
        stageId: leadFields.stageId,
        headline: leadFields.headline.optional(),
        profileUrl: leadFields.profileUrl.optional(),
        location: leadFields.location.optional(),
        notes: leadFields.notes.optional(),
        companyId: leadFields.companyId.optional(),
      },
      annotations: write,
    },
    async (input) =>
      toResult(
        await callApi('POST', '/leads', {
          headline: null,
          profileUrl: null,
          location: null,
          notes: null,
          companyId: null,
          ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)),
        }),
      ),
  );

  server.registerTool(
    'crm_update_lead',
    {
      title: 'Editar lead',
      description: 'Solo se modifican los campos enviados; null vacía los opcionales (cargo, URL, ubicación, notas, agencia).',
      inputSchema: {
        id,
        fullName: leadFields.fullName.optional(),
        headline: leadFields.headline.optional(),
        profileUrl: leadFields.profileUrl.optional(),
        location: leadFields.location.optional(),
        notes: leadFields.notes.optional(),
        contactTypeId: leadFields.contactTypeId.optional(),
        companyId: leadFields.companyId.optional(),
        channelId: leadFields.channelId.optional(),
        stageId: leadFields.stageId.optional(),
      },
      annotations: edit,
    },
    async ({ id, ...changes }) =>
      patchResource('/leads', id, changes, (c) => ({
        fullName: c.fullName,
        headline: c.headline,
        profileUrl: c.profileUrl,
        location: c.location,
        notes: c.notes,
        contactTypeId: c.contactTypeId,
        companyId: c.companyId,
        channelId: c.channelId,
        stageId: c.stageId,
      })),
  );

  server.registerTool(
    'crm_move_lead_stage',
    {
      title: 'Mover lead de etapa',
      description: 'Cambia solo la etapa del lead.',
      inputSchema: { id, stageId: id },
      annotations: edit,
    },
    async ({ id, stageId }) => toResult(await callApi('PATCH', `/leads/${id}/stage`, { stageId })),
  );

  // ───────── Mensajes ─────────
  server.registerTool(
    'crm_list_lead_messages',
    {
      title: 'Mensajes de un lead',
      description: 'Historial de mensajes del lead, del más reciente al más antiguo.',
      inputSchema: { leadId: id },
      annotations: read,
    },
    async ({ leadId }) => toResult(await callApi('GET', `/leads/${leadId}/messages`)),
  );

  server.registerTool(
    'crm_list_recent_messages',
    {
      title: 'Mensajes recientes',
      description: 'Los últimos 100 mensajes de todos los leads.',
      annotations: read,
    },
    async () => toResult(await callApi('GET', '/messages')),
  );

  server.registerTool(
    'crm_create_message',
    {
      title: 'Registrar mensaje',
      description: 'Anota un mensaje enviado o recibido con un lead.',
      inputSchema: {
        leadId: id,
        direction: z.enum(['sent', 'received']).describe('«sent» = lo envié yo; «received» = lo recibí.'),
        content: text(8000),
        channelId: id.describe('Id del canal por el que se habló.'),
        sentAt: dateTime.optional().describe('Si se omite, se usa la fecha y hora actuales (Europa/Madrid).'),
        templateId: id.optional().describe('Id de la plantilla en la que se basa el mensaje, para medir cuántas respuestas consigue.'),
      },
      annotations: write,
    },
    async ({ leadId, direction, content, channelId, sentAt, templateId }) =>
      toResult(
        await callApi('POST', `/leads/${leadId}/messages`, {
          direction,
          content,
          channelId,
          sentAt: sentAt ?? nowLocal(),
          templateId: templateId ?? null,
        }),
      ),
  );

  server.registerTool(
    'crm_update_message',
    {
      title: 'Editar mensaje',
      description: 'Solo se modifican los campos enviados.',
      inputSchema: {
        id,
        direction: z.enum(['sent', 'received']).optional(),
        content: text(8000).optional(),
        channelId: id.optional(),
        sentAt: dateTime.optional(),
        templateId: id.nullable().optional().describe('Plantilla en la que se basa. null para desvincularla.'),
      },
      annotations: edit,
    },
    async ({ id, ...changes }) =>
      patchResource('/messages', id, changes, (c) => ({
        direction: c.direction,
        content: c.content,
        channelId: c.channelId,
        sentAt: c.sentAt,
        templateId: c.templateId,
      })),
  );

  // ───────── Plantillas de mensajes ─────────
  const placeholderHelp = PLACEHOLDERS.map((p) => `{${p.key}} = ${p.label.toLowerCase()}`).join(', ');

  server.registerTool(
    'crm_list_message_templates',
    {
      title: 'Listar plantillas de mensajes',
      description:
        'Plantillas con su canal y sus resultados: uses (mensajes enviados con ella), leadsContacted y leadsReplied ' +
        '(leads que respondieron después de recibirla).',
      annotations: read,
    },
    async () => toResult(await callApi('GET', '/message-templates')),
  );

  server.registerTool(
    'crm_get_message_template',
    {
      title: 'Ver plantilla',
      inputSchema: { id },
      annotations: read,
    },
    async ({ id }) => toResult(await callApi('GET', `/message-templates/${id}`)),
  );

  server.registerTool(
    'crm_create_message_template',
    {
      title: 'Crear plantilla de mensaje',
      description: `Marcadores disponibles: ${placeholderHelp}. La respuesta avisa en unknownPlaceholders de los que no existen.`,
      inputSchema: {
        name: text(80).describe('Nombre único de la plantilla.'),
        content: text(8000),
        channelId: id.nullable().optional().describe('Canal para el que está pensada (opcional).'),
      },
      annotations: write,
    },
    async ({ name, content, channelId }) =>
      toResult(await callApi('POST', '/message-templates', { name, content, channelId: channelId ?? null })),
  );

  server.registerTool(
    'crm_update_message_template',
    {
      title: 'Editar plantilla de mensaje',
      description: 'Solo se modifican los campos enviados. Los mensajes ya registrados no cambian.',
      inputSchema: {
        id,
        name: text(80).optional(),
        content: text(8000).optional(),
        channelId: id.nullable().optional(),
      },
      annotations: edit,
    },
    async ({ id, ...changes }) =>
      patchResource('/message-templates', id, changes, (c) => ({ name: c.name, content: c.content, channelId: c.channelId })),
  );

  server.registerTool(
    'crm_render_message_template',
    {
      title: 'Preparar mensaje con plantilla',
      description:
        'Rellena la plantilla con los datos de un lead y devuelve el texto listo para copiar. No registra nada: ' +
        'missingPlaceholders lista los marcadores sin dato en el lead, que quedan visibles para completarlos a mano.',
      inputSchema: { id: id.describe('Id de la plantilla.'), leadId: id },
      annotations: read,
    },
    async ({ id, leadId }) => toResult(await callApi('POST', `/message-templates/${id}/render`, { leadId })),
  );

  // ───────── Importar y exportar (CSV) ─────────
  server.registerTool(
    'crm_export_csv',
    {
      title: 'Exportar a CSV',
      description:
        'Devuelve el CSV (separador «;», UTF-8) de leads, mensajes, seguimientos, agencias o plantillas. ' +
        'Los leads aceptan los mismos filtros que crm_list_leads.',
      inputSchema: {
        entity: z.enum(EXPORT_ENTITIES).describe('leads | messages | follow-ups | companies | templates'),
        q: z.string().optional(),
        stageId: id.optional(),
        contactTypeId: id.optional(),
        channelId: id.optional(),
        companyId: id.optional(),
      },
      annotations: read,
    },
    async ({ entity, ...filters }) => {
      const result = await callApiText(`/export/${entity}${entity === 'leads' ? query(filters) : ''}`);
      if (!result.ok) return toResult(result);
      return { content: [{ type: 'text', text: result.text.replace(/^\uFEFF/, '') }] };
    },
  );

  server.registerTool(
    'crm_get_import_format',
    {
      title: 'Formato para importar leads',
      description: 'Columnas del CSV de importación (y cuáles son obligatorias), máximo de filas y nombres válidos de tipos, canales y etapas.',
      annotations: read,
    },
    async () => toResult(await callApi('GET', '/import/leads/format')),
  );

  server.registerTool(
    'crm_import_leads_csv',
    {
      title: 'Importar leads desde CSV',
      description:
        'Importa leads desde un CSV con las columnas de crm_get_import_format (separador «;» o «,»). ' +
        'Con dryRun=true (por defecto) solo devuelve el informe fila a fila sin guardar nada; enséñaselo al usuario ' +
        'y repite con dryRun=false solo cuando lo confirme. Se omiten las filas con errores, las de ejemplo y las de URL ya existente. ' +
        'Las agencias que no existan se crean; tipos, canales y etapas solo si createMissingCatalogs=true.',
      inputSchema: {
        csv: z.string().max(1_000_000).describe('Contenido completo del CSV, con la fila de cabecera.'),
        dryRun: z.boolean().default(true),
        createMissingCatalogs: z.boolean().default(false),
      },
      annotations: write,
    },
    async ({ csv, dryRun, createMissingCatalogs }) =>
      toResult(await callApi('POST', '/import/leads', { csv, dryRun, createMissingCatalogs })),
  );

  // ───────── Seguimientos ─────────
  server.registerTool(
    'crm_list_pending_follow_ups',
    {
      title: 'Seguimientos pendientes',
      description: 'Todos los seguimientos sin completar de todos los leads, ordenados por fecha (los vencidos primero).',
      annotations: read,
    },
    async () => toResult(await callApi('GET', '/follow-ups')),
  );

  server.registerTool(
    'crm_list_lead_follow_ups',
    {
      title: 'Seguimientos de un lead',
      description: 'Seguimientos pendientes y completados de un lead.',
      inputSchema: { leadId: id },
      annotations: read,
    },
    async ({ leadId }) => toResult(await callApi('GET', `/leads/${leadId}/follow-ups`)),
  );

  server.registerTool(
    'crm_create_follow_up',
    {
      title: 'Programar seguimiento',
      description: 'Crea una próxima acción con un lead en una fecha.',
      inputSchema: { leadId: id, dueDate: date, description: text(500) },
      annotations: write,
    },
    async ({ leadId, dueDate, description }) =>
      toResult(await callApi('POST', `/leads/${leadId}/follow-ups`, { dueDate, description, completed: false })),
  );

  server.registerTool(
    'crm_update_follow_up',
    {
      title: 'Editar seguimiento',
      description: 'Cambia la fecha, el texto o si está completado. Solo se modifican los campos enviados.',
      inputSchema: {
        id,
        dueDate: date.optional(),
        description: text(500).optional(),
        completed: z.boolean().optional().describe('true = hecho; false = reabrir.'),
      },
      annotations: edit,
    },
    async ({ id, ...changes }) =>
      patchResource('/follow-ups', id, changes, (c) => ({
        dueDate: c.dueDate,
        description: c.description,
        completed: Boolean(c.completedAt),
      })),
  );

  // ───────── Borrado (permanente) ─────────
  server.registerTool(
    'crm_delete_lead',
    {
      title: 'Borrar lead',
      description: 'Borra el lead y, en cascada, TODOS sus mensajes y seguimientos. No se puede deshacer.',
      inputSchema: { id },
      annotations: destroy,
    },
    async ({ id }) => removeResource('/leads', id, 'Lead borrado.'),
  );

  server.registerTool(
    'crm_delete_message',
    { title: 'Borrar mensaje', description: 'Borra un mensaje. No se puede deshacer.', inputSchema: { id }, annotations: destroy },
    async ({ id }) => removeResource('/messages', id, 'Mensaje borrado.'),
  );

  server.registerTool(
    'crm_delete_follow_up',
    { title: 'Borrar seguimiento', description: 'Borra un seguimiento. No se puede deshacer.', inputSchema: { id }, annotations: destroy },
    async ({ id }) => removeResource('/follow-ups', id, 'Seguimiento borrado.'),
  );

  server.registerTool(
    'crm_delete_company',
    {
      title: 'Borrar agencia',
      description: 'Borra la agencia. Sus contactos NO se borran: se quedan sin agencia. No se puede deshacer.',
      inputSchema: { id },
      annotations: destroy,
    },
    async ({ id }) => removeResource('/companies', id, 'Agencia borrada.'),
  );

  server.registerTool(
    'crm_delete_stage',
    {
      title: 'Borrar etapa',
      description: 'Borra una etapa del embudo. Falla si algún lead está en ella: muévelo antes con crm_move_lead_stage.',
      inputSchema: { id },
      annotations: destroy,
    },
    async ({ id }) => removeResource('/stages', id, 'Etapa borrada.'),
  );

  server.registerTool(
    'crm_delete_catalog_item',
    {
      title: 'Borrar tipo de contacto o canal',
      description: 'Falla si algún lead (o, en canales, algún mensaje) lo usa: cámbialos antes.',
      inputSchema: { catalog: catalogKind, id },
      annotations: destroy,
    },
    async ({ catalog, id }) => removeResource(`/${catalog}`, id, catalog === 'channels' ? 'Canal borrado.' : 'Tipo de contacto borrado.'),
  );

  server.registerTool(
    'crm_delete_message_template',
    {
      title: 'Borrar plantilla de mensaje',
      description: 'Los mensajes registrados con ella se conservan; solo pierden el vínculo con la plantilla (y sus estadísticas).',
      inputSchema: { id },
      annotations: destroy,
    },
    async ({ id }) => removeResource('/message-templates', id, 'Plantilla borrada.'),
  );

  return server;
}
