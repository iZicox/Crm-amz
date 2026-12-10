/**
 * Importación de leads desde CSV.
 *
 * 1. Lee el CSV y localiza las columnas por su nombre (da igual el orden; se ignoran las desconocidas,
 *    así que un CSV exportado desde el CRM se puede volver a importar).
 * 2. Valida cada fila con las mismas reglas que la API (leadInput) y resuelve tipo, canal, etapa y
 *    agencia por su NOMBRE, no por id.
 * 3. Si no es una simulación, escribe todo en un único lote de D1 (atómico): si algo falla, no se
 *    guarda nada.
 */
import { asc, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { channels, companies, contactTypes, leads, stages } from '../db/schema';
import { HttpError } from '../errors';
import { parseCsv, unprotectFormula } from '../../lib/csv';
import { leadInput, type ImportLeadsInput } from '../../lib/validation';

/** Columnas de importación, en el orden de la plantilla. */
export const LEAD_COLUMNS = [
  { key: 'nombre', label: 'Nombre completo', required: true },
  { key: 'cargo', label: 'Cargo o titular', required: false },
  { key: 'url_perfil', label: 'URL del perfil (https://...)', required: false },
  { key: 'ubicacion', label: 'Ubicación', required: false },
  { key: 'tipo_contacto', label: 'Tipo de contacto (nombre exacto)', required: true },
  { key: 'agencia', label: 'Agencia (se crea si no existe; vacío = autónomo)', required: false },
  { key: 'canal', label: 'Canal de origen (nombre exacto)', required: true },
  { key: 'etapa', label: 'Etapa (nombre exacto; vacío = la primera)', required: false },
  { key: 'notas', label: 'Notas', required: false },
] as const;

type ColumnKey = (typeof LEAD_COLUMNS)[number]['key'];

export const MAX_IMPORT_ROWS = 200;
/** D1 admite 100 parámetros por consulta; cada lead usa 9, así que se insertan de 10 en 10. */
const ROWS_PER_INSERT = 10;

/** Otros nombres de columna que se aceptan (sin tildes, en minúsculas). */
const ALIASES: Record<string, ColumnKey> = {
  nombre_completo: 'nombre',
  name: 'nombre',
  titular: 'cargo',
  puesto: 'cargo',
  headline: 'cargo',
  url: 'url_perfil',
  linkedin: 'url_perfil',
  perfil: 'url_perfil',
  ubicación: 'ubicacion',
  ciudad: 'ubicacion',
  tipo: 'tipo_contacto',
  tipo_de_contacto: 'tipo_contacto',
  empresa: 'agencia',
  compania: 'agencia',
  origen: 'canal',
  canal_de_origen: 'canal',
  estado: 'etapa',
  nota: 'notas',
};

const normalizeHeader = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s-]+/g, '_');

/** Comparación de nombres de catálogo: sin distinguir mayúsculas ni espacios de más. */
const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');

const fieldLabels: Record<string, string> = {
  fullName: 'nombre',
  headline: 'cargo',
  profileUrl: 'url_perfil',
  location: 'ubicacion',
  notes: 'notas',
};

export type ImportRowStatus = 'ok' | 'error' | 'duplicate' | 'example';

export type ImportRow = {
  row: number;
  fullName: string;
  status: ImportRowStatus;
  errors: string[];
  warnings: string[];
  contactType?: string;
  company?: string | null;
  channel?: string;
  stage?: string;
};

type CatalogKind = 'contactTypes' | 'channels' | 'stages' | 'companies';

export type ImportReport = {
  dryRun: boolean;
  totalRows: number;
  valid: number;
  errors: number;
  duplicates: number;
  examples: number;
  imported: number;
  ignoredColumns: string[];
  toCreate: Record<CatalogKind, string[]>;
  rows: ImportRow[];
};

type Prepared = {
  fullName: string;
  headline: string | null;
  profileUrl: string | null;
  location: string | null;
  notes: string | null;
  contactType: string;
  company: string | null;
  channel: string;
  stage: string;
};

export async function importLeads(db: Db, input: ImportLeadsInput): Promise<ImportReport> {
  const table = parseCsv(input.csv);
  if (table.length === 0) throw new HttpError(400, 'El archivo no tiene filas.');

  // Cabecera
  const columnIndex = new Map<ColumnKey, number>();
  const ignoredColumns: string[] = [];
  table[0].forEach((raw, index) => {
    const name = normalizeHeader(raw);
    const column = (LEAD_COLUMNS.find((c) => c.key === name)?.key ?? ALIASES[name]) as ColumnKey | undefined;
    if (column && !columnIndex.has(column)) columnIndex.set(column, index);
    else if (raw.trim()) ignoredColumns.push(raw.trim());
  });
  const missingColumns = LEAD_COLUMNS.filter((c) => c.required && !columnIndex.has(c.key)).map((c) => c.key);
  if (missingColumns.length) {
    throw new HttpError(
      400,
      `Faltan columnas obligatorias: ${missingColumns.join(', ')}. Descarga la plantilla para ver el formato.`,
    );
  }

  const dataRows = table.slice(1);
  if (dataRows.length === 0) throw new HttpError(400, 'El archivo solo tiene la cabecera: añade al menos una fila.');
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw new HttpError(400, `El archivo tiene ${dataRows.length} filas; el máximo es ${MAX_IMPORT_ROWS}. Divídelo en varios archivos.`);
  }

  // Datos actuales
  const [typeRows, channelRows, stageRows, companyRows, leadRows] = await Promise.all([
    db.select({ name: contactTypes.name }).from(contactTypes),
    db.select({ name: channels.name }).from(channels),
    db.select({ name: stages.name }).from(stages).orderBy(asc(stages.position), asc(stages.name)),
    db.select({ name: companies.name }).from(companies),
    db.select({ fullName: leads.fullName, profileUrl: leads.profileUrl }).from(leads),
  ]);
  const existing: Record<CatalogKind, Map<string, string>> = {
    contactTypes: new Map(typeRows.map((r) => [key(r.name), r.name])),
    channels: new Map(channelRows.map((r) => [key(r.name), r.name])),
    stages: new Map(stageRows.map((r) => [key(r.name), r.name])),
    companies: new Map(companyRows.map((r) => [key(r.name), r.name])),
  };
  const firstStage = stageRows[0]?.name ?? null;
  const existingUrls = new Set(leadRows.map((l) => l.profileUrl).filter(Boolean));
  const existingNames = new Set(leadRows.map((l) => key(l.fullName)));

  const pending: Record<CatalogKind, Map<string, string>> = {
    contactTypes: new Map(),
    channels: new Map(),
    stages: new Map(),
    companies: new Map(),
  };
  const kindLabel: Record<CatalogKind, string> = {
    contactTypes: 'los tipos de contacto',
    channels: 'los canales',
    stages: 'las etapas',
    companies: 'las agencias',
  };

  const rows: ImportRow[] = [];
  const prepared = new Map<number, Prepared>();
  const seenUrls = new Map<string, number>();
  const usedNew: Record<CatalogKind, Set<string>> = {
    contactTypes: new Set(),
    channels: new Set(),
    stages: new Set(),
    companies: new Set(),
  };

  dataRows.forEach((cells, i) => {
    const rowNumber = i + 2; // fila 1 = cabecera
    const get = (column: ColumnKey) => {
      const index = columnIndex.get(column);
      return index === undefined ? '' : unprotectFormula((cells[index] ?? '').trim());
    };
    const fullName = get('nombre');
    const result: ImportRow = { row: rowNumber, fullName, status: 'ok', errors: [], warnings: [] };
    rows.push(result);

    if (/^ejemplo\b/i.test(fullName)) {
      result.status = 'example';
      result.warnings.push('Fila de ejemplo de la plantilla: se omite.');
      return;
    }

    const newNames: [CatalogKind, string][] = [];
    const resolve = (kind: CatalogKind, value: string, column: string): string | null => {
      if (!value) return null;
      const found = existing[kind].get(key(value)) ?? pending[kind].get(key(value));
      if (found) {
        if (pending[kind].has(key(value))) newNames.push([kind, found]);
        return found;
      }
      if (kind === 'companies' || input.createMissingCatalogs) {
        pending[kind].set(key(value), value.replace(/\s+/g, ' '));
        newNames.push([kind, value.replace(/\s+/g, ' ')]);
        return value.replace(/\s+/g, ' ');
      }
      result.errors.push(`${column}: «${value}» no existe en ${kindLabel[kind]}. Créalo en Configuración o marca «Crear los que falten».`);
      return null;
    };

    const typeValue = get('tipo_contacto');
    const channelValue = get('canal');
    const stageValue = get('etapa');
    const contactType = resolve('contactTypes', typeValue, 'tipo_contacto');
    const channel = resolve('channels', channelValue, 'canal');
    const company = resolve('companies', get('agencia'), 'agencia');
    let stage = resolve('stages', stageValue, 'etapa');
    if (!typeValue) result.errors.push('tipo_contacto: es obligatorio.');
    if (!channelValue) result.errors.push('canal: es obligatorio.');
    if (!stageValue) {
      stage = firstStage;
      if (!stage) result.errors.push('etapa: no hay ninguna etapa creada. Créala en Configuración o indícala en el archivo.');
    }

    // Mismas reglas que la API. Los ids son ficticios: aquí solo se validan los textos.
    const candidate = {
      fullName,
      headline: get('cargo'),
      profileUrl: get('url_perfil'),
      location: get('ubicacion'),
      notes: get('notas'),
      contactTypeId: 1,
      companyId: company ? 1 : null,
      channelId: 1,
      stageId: 1,
    };
    const parsed = leadInput.safeParse(candidate);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? '');
        if (field in fieldLabels) result.errors.push(`${fieldLabels[field]}: ${issue.message}`);
      }
    }

    Object.assign(result, { contactType: contactType ?? undefined, company, channel: channel ?? undefined, stage: stage ?? undefined });

    if (result.errors.length || !parsed.success || !contactType || !channel || !stage) {
      result.status = 'error';
      return;
    }

    const url = parsed.data.profileUrl;
    if (url) {
      if (existingUrls.has(url)) {
        result.status = 'duplicate';
        result.warnings.push('Ya hay un lead con esa URL de perfil: se omite.');
        return;
      }
      const previous = seenUrls.get(url);
      if (previous) {
        result.status = 'duplicate';
        result.warnings.push(`URL repetida en el archivo (fila ${previous}): se omite.`);
        return;
      }
      seenUrls.set(url, rowNumber);
    }
    if (existingNames.has(key(fullName))) {
      result.warnings.push(
        url
          ? 'Ya hay un lead con el mismo nombre y otra URL: revisa que no sea la misma persona.'
          : 'Ya hay un lead con el mismo nombre (sin URL no se puede saber si es la misma persona).',
      );
    }

    for (const [kind, name] of newNames) usedNew[kind].add(name);
    prepared.set(rowNumber, {
      fullName: parsed.data.fullName,
      headline: parsed.data.headline,
      profileUrl: url,
      location: parsed.data.location,
      notes: parsed.data.notes,
      contactType,
      company,
      channel,
      stage,
    });
  });

  const count = (status: ImportRowStatus) => rows.filter((r) => r.status === status).length;
  const report: ImportReport = {
    dryRun: input.dryRun,
    totalRows: rows.length,
    valid: count('ok'),
    errors: count('error'),
    duplicates: count('duplicate'),
    examples: count('example'),
    imported: 0,
    ignoredColumns,
    // Solo lo que de verdad se crearía (lo que usan las filas válidas).
    toCreate: {
      contactTypes: [...usedNew.contactTypes],
      channels: [...usedNew.channels],
      stages: [...usedNew.stages],
      companies: [...usedNew.companies],
    },
    rows,
  };

  if (input.dryRun || prepared.size === 0) return report;

  // Escritura en un único lote atómico.
  const statements = [];
  if (report.toCreate.contactTypes.length) {
    statements.push(db.insert(contactTypes).values(report.toCreate.contactTypes.map((name) => ({ name }))).onConflictDoNothing());
  }
  if (report.toCreate.channels.length) {
    statements.push(db.insert(channels).values(report.toCreate.channels.map((name) => ({ name }))).onConflictDoNothing());
  }
  if (report.toCreate.stages.length) {
    const [{ maxPosition }] = await db.select({ maxPosition: sql<number>`coalesce(max(${stages.position}), 0)` }).from(stages);
    statements.push(
      db
        .insert(stages)
        .values(report.toCreate.stages.map((name, i) => ({ name, position: maxPosition + i + 1 })))
        .onConflictDoNothing(),
    );
  }
  if (report.toCreate.companies.length) {
    statements.push(db.insert(companies).values(report.toCreate.companies.map((name) => ({ name }))).onConflictDoNothing());
  }

  const values = [...prepared.values()].map((p) => ({
    fullName: p.fullName,
    headline: p.headline,
    profileUrl: p.profileUrl,
    location: p.location,
    notes: p.notes,
    contactTypeId: sql<number>`(select ${contactTypes.id} from ${contactTypes} where ${contactTypes.name} = ${p.contactType})`,
    companyId: p.company ? sql<number>`(select ${companies.id} from ${companies} where ${companies.name} = ${p.company})` : null,
    channelId: sql<number>`(select ${channels.id} from ${channels} where ${channels.name} = ${p.channel})`,
    stageId: sql<number>`(select ${stages.id} from ${stages} where ${stages.name} = ${p.stage})`,
  }));
  for (let i = 0; i < values.length; i += ROWS_PER_INSERT) {
    statements.push(db.insert(leads).values(values.slice(i, i + ROWS_PER_INSERT)));
  }

  await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
  report.imported = prepared.size;
  return report;
}
