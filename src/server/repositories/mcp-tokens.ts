import { desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { mcpTokens } from '../db/schema';
import { nowUtc } from './shared';

/** Columnas que se pueden enseñar: nunca la huella. */
const publicColumns = {
  id: mcpTokens.id,
  name: mcpTokens.name,
  tokenPrefix: mcpTokens.tokenPrefix,
  expiresAt: mcpTokens.expiresAt,
  lastUsedAt: mcpTokens.lastUsedAt,
  createdAt: mcpTokens.createdAt,
  expired: sql<boolean>`(${mcpTokens.expiresAt} is not null and ${mcpTokens.expiresAt} <= ${nowUtc})`,
};

export function mcpTokenRepository(db: Db) {
  return {
    list() {
      return db.select(publicColumns).from(mcpTokens).orderBy(desc(mcpTokens.createdAt), desc(mcpTokens.id));
    },

    async create(values: { name: string; tokenHash: string; tokenPrefix: string; expiresAt: string | null }) {
      const [row] = await db.insert(mcpTokens).values(values).returning({
        id: mcpTokens.id,
        name: mcpTokens.name,
        tokenPrefix: mcpTokens.tokenPrefix,
        expiresAt: mcpTokens.expiresAt,
        createdAt: mcpTokens.createdAt,
      });
      return row;
    },

    /** Revoca (borra) el token: deja de funcionar al instante. */
    async remove(id: number) {
      const [row] = await db.delete(mcpTokens).where(eq(mcpTokens.id, id)).returning({ id: mcpTokens.id });
      return row ?? null;
    },

    /** Token válido (existe y no ha caducado) a partir de su huella; anota el último uso. */
    async authenticate(tokenHash: string) {
      const [row] = await db
        .select({ id: mcpTokens.id, lastUsedAt: mcpTokens.lastUsedAt })
        .from(mcpTokens)
        .where(sql`${mcpTokens.tokenHash} = ${tokenHash} and (${mcpTokens.expiresAt} is null or ${mcpTokens.expiresAt} > ${nowUtc})`);
      if (!row) return false;
      // Se anota como máximo una vez por minuto para no escribir en cada petición.
      await db
        .update(mcpTokens)
        .set({ lastUsedAt: nowUtc })
        .where(sql`${mcpTokens.id} = ${row.id} and (${mcpTokens.lastUsedAt} is null or ${mcpTokens.lastUsedAt} < strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 minute'))`);
      return true;
    },
  };
}
