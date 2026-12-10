/**
 * Lectura y escritura de CSV (RFC 4180) pensadas para Excel y Google Sheets en español.
 * - Al escribir se usa «;» como separador y BOM UTF-8, que es lo que Excel en español abre bien.
 * - Al leer se detecta el separador («;», «,» o tabulador) y se ignora el BOM.
 */

export const CSV_DELIMITER = ';';
const BOM = '﻿';

/** Evita que Excel interprete como fórmula un texto que empieza por =, +, - o @ (inyección CSV). */
function protectFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Deshace la protección anterior al importar. */
export function unprotectFormula(value: string): string {
  return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

function escapeCell(value: unknown, delimiter: string): string {
  if (value === null || value === undefined) return '';
  const text = protectFormula(typeof value === 'boolean' ? (value ? 'sí' : 'no') : String(value));
  return /["\r\n]/.test(text) || text.includes(delimiter) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: readonly string[], rows: readonly (readonly unknown[])[], delimiter = CSV_DELIMITER): string {
  const lines = [headers, ...rows].map((row) => row.map((cell) => escapeCell(cell, delimiter)).join(delimiter));
  return BOM + lines.join('\r\n') + '\r\n';
}

function detectDelimiter(text: string): string {
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const counts = [';', ',', '\t'].map((d) => [d, firstLine.split(d).length - 1] as const);
  return counts.sort((a, b) => b[1] - a[1])[0][1] > 0 ? counts[0][0] : CSV_DELIMITER;
}

/** Devuelve las filas como listas de celdas. Respeta comillas, comillas dobles y saltos de línea dentro de celdas. */
export function parseCsv(input: string): string[][] {
  const text = input.startsWith(BOM) ? input.slice(1) : input;
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  // Fuera las filas totalmente vacías (líneas en blanco al final, por ejemplo).
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Nombre de archivo con la fecha de hoy: crm-leads-2026-12-10.csv */
export function csvFileName(entity: string): string {
  return `crm-${entity}-${new Date().toISOString().slice(0, 10)}.csv`;
}
