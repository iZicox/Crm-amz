import { sql } from 'drizzle-orm';

/** Expresión SQL para la marca de tiempo actual en UTC (mismo formato que los valores por defecto). */
export const nowUtc = sql`(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))`;
