/**
 * Importación de leads en el navegador: lee el archivo, pide la revisión (dryRun) a la API,
 * enseña el informe y, si confirmas, repite la llamada para importar.
 * Todo el texto del archivo se pinta con textContent (nunca como HTML).
 */

type Row = { row: number; fullName: string; status: 'ok' | 'error' | 'duplicate' | 'example'; errors: string[]; warnings: string[] };
type Report = {
  dryRun: boolean;
  totalRows: number;
  valid: number;
  errors: number;
  duplicates: number;
  examples: number;
  imported: number;
  ignoredColumns: string[];
  toCreate: Record<'contactTypes' | 'channels' | 'stages' | 'companies', string[]>;
  rows: Row[];
};

const MAX_BYTES = 1_000_000;

/** Excel a veces guarda en Windows-1252 en lugar de UTF-8: si no es UTF-8 válido, se lee así. */
export async function readCsvFile(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error('El archivo supera 1 MB: divídelo en varios.');
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

const statusLabel: Record<Row['status'], [string, string]> = {
  ok: ['Se importará', 'badge-ok'],
  error: ['Con errores', 'badge-danger'],
  duplicate: ['Duplicado', 'badge-warn'],
  example: ['Ejemplo', ''],
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  for (const child of children) node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  return node;
}

function labelled(cell: HTMLTableCellElement, label: string) {
  cell.dataset.label = label;
  return cell;
}

async function callImport(csv: string, dryRun: boolean, createMissingCatalogs: boolean): Promise<Report> {
  const response = await fetch('/api/import/leads', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ csv, dryRun, createMissingCatalogs }),
  });
  const body = (await response.json().catch(() => null)) as (Report & { error?: string }) | null;
  if (!response.ok || !body) throw new Error(body?.error ?? `Error ${response.status} al importar.`);
  return body as Report;
}

export function runImport(opts: { form: HTMLFormElement; report: HTMLElement; done: HTMLElement; readFile: (f: File) => Promise<string> }) {
  const { form, report, done } = opts;
  const formError = form.querySelector<HTMLElement>('.form-error')!;
  const confirmButton = report.querySelector<HTMLButtonElement>('[data-confirm-import]')!;
  const reportError = report.querySelector<HTMLElement>('[data-import-error]')!;
  let csv = '';
  let createMissing = false;

  function render(r: Report) {
    const stat = (label: string, value: number, hint = '') =>
      el('div', { className: 'card stat' }, el('div', { className: 'label' }, label), el('div', { className: 'value' }, String(value)), el('div', { className: 'hint' }, hint));
    report.querySelector('[data-summary]')!.replaceChildren(
      stat('Se importarán', r.valid),
      stat('Con errores', r.errors, 'se omiten'),
      stat('Duplicados', r.duplicates, 'ya estaban o repetidos'),
      stat('Filas leídas', r.totalRows, r.examples ? `${r.examples} de ejemplo` : ''),
    );

    const labels = { companies: 'Agencias nuevas', contactTypes: 'Tipos de contacto nuevos', channels: 'Canales nuevos', stages: 'Etapas nuevas' } as const;
    const created = (Object.keys(labels) as (keyof typeof labels)[])
      .filter((k) => r.toCreate[k].length)
      .map((k) => el('p', { className: 'small' }, el('strong', {}, `${labels[k]}: `), r.toCreate[k].join(' · ')));
    if (r.ignoredColumns.length) created.push(el('p', { className: 'small muted' }, `Columnas ignoradas: ${r.ignoredColumns.join(', ')}`));
    report.querySelector('[data-to-create]')!.replaceChildren(...created);

    report.querySelector('[data-rows]')!.replaceChildren(
      ...r.rows.map((row) => {
        const [label, badge] = statusLabel[row.status];
        const details = [...row.errors, ...row.warnings];
        return el(
          'tr',
          {},
          el('td', { className: 'small' }, String(row.row)),
          el('td', { className: 'cell-main' }, row.fullName || '(sin nombre)'),
          labelled(el('td', {}, el('span', { className: `badge ${badge}` }, label)), 'Estado'),
          labelled(el('td', { className: 'small cell-text' }, details.length ? el('ul', { className: 'import-notes' }, ...details.map((d) => el('li', {}, d))) : ''), 'Detalle'),
        );
      }),
    );

    confirmButton.hidden = r.valid === 0;
    confirmButton.textContent = `Importar ${r.valid} ${r.valid === 1 ? 'lead' : 'leads'}`;
    reportError.textContent = r.valid === 0 ? 'No hay ninguna fila válida para importar. Corrige el archivo y vuelve a subirlo.' : '';
    report.hidden = false;
    report.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    formError.textContent = '';
    const file = (form.elements.namedItem('file') as HTMLInputElement).files?.[0];
    if (!file) {
      formError.textContent = 'Elige un archivo CSV.';
      return;
    }
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    button.disabled = true;
    try {
      csv = await opts.readFile(file);
      createMissing = (form.elements.namedItem('createMissingCatalogs') as HTMLInputElement).checked;
      render(await callImport(csv, true, createMissing));
    } catch (error) {
      report.hidden = true;
      formError.textContent = error instanceof Error ? error.message : 'No se ha podido leer el archivo.';
    } finally {
      button.disabled = false;
    }
  });

  confirmButton.addEventListener('click', async () => {
    confirmButton.disabled = true;
    reportError.textContent = '';
    try {
      const r = await callImport(csv, false, createMissing);
      report.hidden = true;
      form.closest('section')!.hidden = true;
      const skipped = r.totalRows - r.imported - r.examples;
      done.querySelector('[data-done-text]')!.textContent =
        `Se han importado ${r.imported} ${r.imported === 1 ? 'lead' : 'leads'}.` + (skipped > 0 ? ` ${skipped} filas se omitieron (errores o duplicados).` : '');
      done.hidden = false;
      done.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      reportError.textContent = error instanceof Error ? error.message : 'No se ha podido importar.';
    } finally {
      confirmButton.disabled = false;
    }
  });

  report.querySelector('[data-reset-import]')!.addEventListener('click', () => {
    report.hidden = true;
    form.reset();
    form.scrollIntoView({ behavior: 'smooth' });
  });
}
