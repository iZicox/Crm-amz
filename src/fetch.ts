/**
 * Punto de entrada del Worker: una app de Hono.
 * - Todas las rutas piden usuario y contraseña (ver src/server/auth.ts).
 * - /api/* lo atiende la API REST del CRM (Hono + Drizzle sobre D1).
 * - Todo lo demás lo renderiza Astro (páginas, middleware y página 404).
 */
import { Hono } from 'hono';
import { astro } from 'astro/hono';
import { requireAuth } from './server/auth';
import { api } from './server/app';

const app = new Hono();

app.use(requireAuth());
app.route('/api', api);
app.use(astro());

export default app;
