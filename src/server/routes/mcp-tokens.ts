import { Hono } from 'hono';
import type { AppEnv } from '../app';
import { notFound } from '../errors';
import { mcpTokenRepository } from '../repositories/mcp-tokens';
import { expiryFromDays, generateToken } from '../tokens';
import { TOKEN_EXPIRATIONS, mcpTokenInput } from '../../lib/validation';
import { idParam, validate } from './validate';

/**
 * Gestión de los tokens del MCP. Solo la usa la web (protegida con usuario y contraseña):
 * el propio MCP no tiene herramientas para crear tokens.
 */
export const mcpTokenRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json(await mcpTokenRepository(c.var.db).list()))
  .post('/', validate('json', mcpTokenInput), async (c) => {
    const { name, expiresIn } = c.req.valid('json');
    const { token, hash, prefix } = await generateToken();
    const row = await mcpTokenRepository(c.var.db).create({
      name,
      tokenHash: hash,
      tokenPrefix: prefix,
      expiresAt: expiryFromDays(TOKEN_EXPIRATIONS[expiresIn]),
    });
    // El token en claro solo existe en esta respuesta; no se guarda ni se puede volver a pedir.
    c.header('cache-control', 'no-store');
    return c.json({ ...row, token }, 201);
  })
  .delete('/:id', idParam, async (c) => {
    const row = await mcpTokenRepository(c.var.db).remove(c.req.valid('param').id);
    if (!row) throw notFound('Token');
    return c.body(null, 204);
  });
