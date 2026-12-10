/** Exportación a CSV. Las columnas de leads coinciden con las de importación (más algunas de solo lectura). */
import type { Db } from '../db/client';
import { catalogRepository } from '../repositories/catalogs';
import { companyRepository } from '../repositories/companies';
import { followUpRepository, leadRepository, messageRepository } from '../repositories/leads';
import { stageRepository } from '../repositories/stages';
import { templateRepository } from '../repositories/templates';
import { toCsv } from '../../lib/csv';
import type { ExportEntity, LeadFilters } from '../../lib/validation';
import { LEAD_COLUMNS } from './import-leads';

const direction = (d: string | null) => (d === 'sent' ? 'enviado' : d === 'received' ? 'recibido' : '');

export async function exportCsv(db: Db, entity: ExportEntity, filters: Partial<LeadFilters> = {}): Promise<string> {
  switch (entity) {
    case 'leads': {
      const rows = await leadRepository(db).list(filters);
      return toCsv(
        ['id', ...LEAD_COLUMNS.map((c) => c.key), 'ultimo_mensaje', 'ultimo_mensaje_de', 'proximo_seguimiento', 'creado', 'actualizado'],
        rows.map((l) => [
          l.id,
          l.fullName,
          l.headline,
          l.profileUrl,
          l.location,
          l.contactTypeName,
          l.companyName,
          l.channelName,
          l.stageName,
          l.notes,
          l.lastMessageAt,
          l.lastMessageDirection === 'sent' ? 'yo' : l.lastMessageDirection === 'received' ? 'el lead' : '',
          l.nextFollowUpAt,
          l.createdAt,
          l.updatedAt,
        ]),
      );
    }
    case 'messages': {
      const rows = await messageRepository(db).listAll();
      return toCsv(
        ['id', 'lead_id', 'lead', 'url_perfil', 'canal', 'direccion', 'fecha', 'plantilla', 'mensaje'],
        rows.map((m) => [m.id, m.leadId, m.leadName, m.leadProfileUrl, m.channelName, direction(m.direction), m.sentAt, m.templateName, m.content]),
      );
    }
    case 'follow-ups': {
      const rows = await followUpRepository(db).listAll();
      return toCsv(
        ['id', 'lead_id', 'lead', 'url_perfil', 'fecha', 'descripcion', 'completado'],
        rows.map((f) => [f.id, f.leadId, f.leadName, f.leadProfileUrl, f.dueDate, f.description, f.completedAt ?? '']),
      );
    }
    case 'companies': {
      const [rows, usage] = await Promise.all([companyRepository(db).list(), companyRepository(db).listWithUsage()]);
      const leadCount = new Map(usage.map((u) => [u.id, u.leadCount]));
      return toCsv(
        ['id', 'nombre', 'web', 'linkedin', 'notas', 'contactos', 'creado'],
        rows.map((c) => [c.id, c.name, c.website, c.linkedinUrl, c.notes, leadCount.get(c.id) ?? 0, c.createdAt]),
      );
    }
    case 'templates': {
      const rows = await templateRepository(db).list();
      return toCsv(
        ['id', 'nombre', 'canal', 'texto', 'usos', 'leads_contactados', 'leads_que_respondieron'],
        rows.map((t) => [t.id, t.name, t.channelName, t.content, t.uses, t.leadsContacted, t.leadsReplied]),
      );
    }
  }
}

/** Plantilla para importar: cabecera y una fila de ejemplo con valores que ya existen en el CRM. */
export async function leadImportTemplate(db: Db): Promise<string> {
  const [types, channels, stages] = await Promise.all([
    catalogRepository(db, 'contact-types').list(),
    catalogRepository(db, 'channels').list(),
    stageRepository(db).list(),
  ]);
  const example: Record<string, string> = {
    nombre: 'EJEMPLO Ana Pérez (borra esta fila)',
    cargo: 'Account Manager en Agencia Ejemplo',
    url_perfil: 'https://www.linkedin.com/in/ejemplo',
    ubicacion: 'Madrid, España',
    tipo_contacto: types[0]?.name ?? 'Gestor autónomo',
    agencia: 'Agencia Ejemplo',
    canal: channels.find((c) => c.name.toLowerCase() === 'linkedin')?.name ?? channels[0]?.name ?? 'LinkedIn',
    etapa: stages[0]?.name ?? 'Por contactar',
    notas: 'Cómo lo conociste, qué servicios ofrece...',
  };
  return toCsv(
    LEAD_COLUMNS.map((c) => c.key),
    [LEAD_COLUMNS.map((c) => example[c.key])],
  );
}
