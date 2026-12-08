import { env } from 'cloudflare:workers';
import type { MiddlewareHandler } from 'hono';
import { basicAuth } from 'hono/basic-auth';
import { db } from './context';
import { mcpTokenRepository } from './repositories/mcp-tokens';
import { TOKEN_PREFIX, hashToken } from './tokens';

type AuthEnv = { AUTH_USER?: string; AUTH_PASSWORD?: string };

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Protege toda la app (páginas y API) con usuario y contraseña (HTTP Basic).
 *
 * - Con el secreto AUTH_PASSWORD definido, se pide siempre (usuario: AUTH_USER o «admin»).
 * - Sin AUTH_PASSWORD solo se permite el acceso desde localhost, para desarrollar en local.
 *   En cualquier otro dominio la app se niega a abrir: así no queda expuesta por olvido.
 */
export function requireAuth(): MiddlewareHandler {
  return async (c, next) => {
    // /mcp tiene su propia autenticación (requireMcpToken).
    if (new URL(c.req.url).pathname === '/mcp') return next();
    const { AUTH_USER, AUTH_PASSWORD } = env as Env & AuthEnv;
    if (!AUTH_PASSWORD) {
      if (LOCAL_HOSTS.has(new URL(c.req.url).hostname)) return next();
      return c.text(
        'El CRM está bloqueado: define el secreto AUTH_PASSWORD con `npx wrangler secret put AUTH_PASSWORD`.',
        503,
      );
    }
    return basicAuth({ username: AUTH_USER || 'admin', password: AUTH_PASSWORD, realm: 'CRM' })(c, next);
  };
}

/**
 * Protege el endpoint /mcp con tokens «Bearer» creados desde la sección «Acceso MCP» de la web.
 * Se comparan por su huella SHA-256; un token caducado o revocado deja de funcionar al instante.
 */
export function requireMcpToken(): MiddlewareHandler {
  return async (c, next) => {
    const header = c.req.header('authorization') ?? '';
    const token = /^Bearer (\S+)$/i.exec(header)?.[1];
    if (token?.startsWith(TOKEN_PREFIX) && (await mcpTokenRepository(db()).authenticate(await hashToken(token)))) {
      return next();
    }
    return c.json({ error: 'Token MCP no válido, caducado o revocado.' }, 401, {
      'WWW-Authenticate': 'Bearer realm="CRM MCP"',
    });
  };
}
