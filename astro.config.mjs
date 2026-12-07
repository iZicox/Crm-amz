// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

// Toda la app se renderiza bajo demanda en un Worker de Cloudflare.
// El punto de entrada del Worker es src/fetch.ts (una app de Hono).
export default defineConfig({
  output: 'server',
  adapter: cloudflare({
    imageService: 'passthrough',
  }),
  // La app no usa sesiones de Astro: así no se crea un KV de sesiones al desplegar.
  session: false,
  security: {
    checkOrigin: true,
  },
});
