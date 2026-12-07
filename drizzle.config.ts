import { defineConfig } from 'drizzle-kit';

// drizzle-kit solo genera los ficheros SQL de migración en ./drizzle.
// Wrangler los aplica a D1 (en local o en remoto) con `wrangler d1 migrations apply`.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/server/db/schema.ts',
  out: './drizzle',
});
