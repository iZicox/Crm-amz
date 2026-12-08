import { env } from 'cloudflare:workers';
import type { MiddlewareHandler } from 'hono';
import { basicAuth } from 'hono/basic-auth';
import { bearerAuth } from 'hono/bearer-auth';
import { timingSafeEqual } from 'hono/utils/buffer';

type AuthEnv = { AUTH_USER?: string; AUTH_PASSWORD?: string; MCP_TOKEN?: string };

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
 * Protege el endpoint /mcp con un token «Bearer» propio (secreto MCP_TOKEN), distinto de la
 * contraseña de la web para poder revocarlo sin cambiarla. Sin MCP_TOKEN solo abre desde localhost.
 */
export function requireMcpToken(): MiddlewareHandler {
  return async (c, next) => {
    const { MCP_TOKEN } = env as Env & AuthEnv;
    if (!MCP_TOKEN) {
      if (LOCAL_HOSTS.has(new URL(c.req.url).hostname)) return next();
      return c.json({ error: 'El endpoint MCP está desactivado: define el secreto MCP_TOKEN.' }, 503);
    }
    return bearerAuth({
      verifyToken: async (token) => timingSafeEqual(token, MCP_TOKEN),
      realm: 'CRM MCP',
    })(c, next);
  };
}
