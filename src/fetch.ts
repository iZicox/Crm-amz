/**
 * Punto de entrada del Worker: una app de Hono.
 * - /mcp es el servidor MCP (Streamable HTTP), protegido con un token Bearer (MCP_TOKEN).
 *   Solo habla con la API de /api, nunca con la base de datos.
 * - El resto de rutas piden usuario y contraseña (ver src/server/auth.ts).
 * - /api/* lo atiende la API REST del CRM (Hono + Drizzle sobre D1).
 * - Todo lo demás lo renderiza Astro (páginas, middleware y página 404).
 */
import { Hono } from 'hono';
import { astro } from 'astro/hono';
import { StreamableHTTPTransport } from '@hono/mcp';
import { requireAuth, requireMcpToken } from './server/auth';
import { api } from './server/app';
import { createCrmMcpServer } from './server/mcp';

const app = new Hono();

app.use(requireAuth());

// Sin estado: un servidor y un transporte nuevos por petición (adecuado para Workers).
app.all('/mcp', requireMcpToken(), async (c) => {
  const server = createCrmMcpServer();
  const transport = new StreamableHTTPTransport();
  await server.connect(transport);
  return transport.handleRequest(c);
});

app.route('/api', api);
app.use(astro());

export default app;
