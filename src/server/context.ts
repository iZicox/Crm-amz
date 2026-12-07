import { env } from 'cloudflare:workers';
import { getDb } from './db/client';

/**
 * Acceso a la base de datos desde cualquier parte del Worker (API de Hono y páginas de Astro).
 * Los bindings de Cloudflare se leen de `cloudflare:workers`, que funciona igual en
 * `astro dev`, en `wrangler dev` y en producción.
 */
export function db() {
  return getDb(env.DB);
}
