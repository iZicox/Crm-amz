/** Utilidades de fechas. Las fechas se guardan como texto ISO (AAAA-MM-DD o AAAA-MM-DDTHH:mm). */

export const TIME_ZONE = 'Europe/Madrid';

const dateFormat = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dateTimeFormat = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});

/** Fecha de hoy (AAAA-MM-DD) en la zona horaria de la aplicación. */
export function today(timeZone = TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** Fecha y hora actuales (AAAA-MM-DDTHH:mm) para un <input type="datetime-local">. */
export function nowLocal(timeZone = TIME_ZONE): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Suma días a una fecha AAAA-MM-DD. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Formatea AAAA-MM-DD. Las fechas sin zona se tratan tal cual se escribieron. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  return dateFormat.format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

/** Formatea AAAA-MM-DDTHH:mm tal cual se escribió (sin conversión de zona). */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  return dateTimeFormat.format(new Date(`${value.slice(0, 16)}:00Z`));
}

/** Días entre hoy y una fecha (negativo si ya pasó). */
export function daysFromToday(date: string): number {
  const ms = Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export function relativeDay(date: string): string {
  const diff = daysFromToday(date);
  if (diff === 0) return 'hoy';
  if (diff === 1) return 'mañana';
  if (diff === -1) return 'ayer';
  return diff > 0 ? `en ${diff} días` : `hace ${-diff} días`;
}

export const directionLabel = { sent: 'Enviado', received: 'Recibido' } as const;
