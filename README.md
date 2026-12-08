# CRM de colaboraciones (Amazon)

CRM personal para registrar agencias, gestores autónomos y compañeros del curso de Amazon con los que quieres
colaborar, y llevar el seguimiento de cada conversación (LinkedIn, comunidad del curso u otros canales).

La app solo guarda lo que tú escribes: no se conecta a LinkedIn ni envía mensajes.

## Tecnología

| Capa | Herramienta |
| --- | --- |
| Ejecución | Cloudflare Workers |
| Base de datos | Cloudflare D1 (SQLite) |
| API | Hono (`/api/*`) |
| Páginas | Astro 7 con el adaptador `@astrojs/cloudflare` |
| ORM y migraciones | Drizzle ORM + drizzle-kit |
| Validación | Zod (compartida entre formularios y API) |
| Lenguaje | TypeScript |

`src/fetch.ts` es el punto de entrada del Worker. Es una app de Hono que pide usuario y contraseña,
atiende `/api/*` con la API REST y pasa el resto de rutas a Astro. Las páginas de Astro leen la base de datos
con los mismos repositorios que la API (`src/server/repositories`). Los formularios envían JSON a la API
(`src/scripts/forms.ts`).

## Qué puedes hacer

- **Inicio**: métricas (leads, a cuántos has escrito, cuántos te han escrito y la tasa), el embudo por etapa,
  la sección «Te toca responder», los seguimientos vencidos o de hoy, los leads sin movimiento y los últimos mensajes.
- **Leads**: crear, editar y borrar, con filtros por texto, etapa, tipo, canal y agencia. Cada ficha tiene:
  - el historial de **mensajes** enviados y recibidos, con canal, fecha y texto (crear, editar y borrar);
  - los **seguimientos**: próximas acciones con fecha, que se pueden marcar como hechos, editar y borrar;
  - un cambio rápido de **etapa**.
- **Seguimientos**: todos los pendientes, agrupados en vencidos, hoy y próximos, y los completados recientes.
- **Agencias**: crear, editar y borrar, con sus contactos.
- **Configuración**: crear, editar y borrar los **tipos de contacto**, los **canales** y las **etapas** del embudo
  (con su orden y si son finales). Un elemento en uso no se puede borrar.

## Modelo de datos (tercera forma normal)

```
contact_types (id, name UNIQUE, description)
channels      (id, name UNIQUE, description)
stages        (id, name UNIQUE, position, is_closed)
companies     (id, name UNIQUE, website, linkedin_url, notes)

leads         (id, full_name, headline, profile_url UNIQUE, location, notes,
               contact_type_id → contact_types, company_id → companies (opcional),
               channel_id → channels, stage_id → stages)
messages      (id, lead_id → leads, channel_id → channels,
               direction ∈ {sent, received}, sent_at, content)
follow_ups    (id, lead_id → leads, due_date, description, completed_at)
mcp_tokens    (id, name, token_hash UNIQUE, token_prefix, expires_at, last_used_at)
```

Todas las tablas tienen además `created_at` (y `updated_at`, salvo `mcp_tokens`).

- **1FN**: todos los valores son atómicos. Los mensajes y los seguimientos de un lead van en sus propias tablas,
  no en columnas repetidas ni en listas.
- **2FN**: todas las claves primarias son simples (`id`), así que ningún atributo depende de una parte de la clave.
- **3FN**: ningún atributo no clave depende de otro atributo no clave.
  - Los nombres de tipo, canal, etapa y agencia se guardan una sola vez; los leads y los mensajes solo llevan la clave ajena.
  - No se guardan datos derivados: la fecha del último mensaje, quién escribió el último, el próximo
    seguimiento y las métricas del inicio se calculan con consultas.

Reglas de integridad:

| Acción | Resultado |
| --- | --- |
| Borrar un lead | Se borran también sus mensajes y seguimientos (`ON DELETE CASCADE`) |
| Borrar una agencia | Sus contactos se quedan sin agencia (`ON DELETE SET NULL`) |
| Borrar un tipo, canal o etapa en uso | Se impide (`ON DELETE RESTRICT`) y la app explica por qué |
| Registrar dos leads con la misma URL de perfil | Se impide |
| Repetir nombre en un catálogo o agencia | Se impide |

El esquema está en `src/server/db/schema.ts` y las migraciones SQL en `drizzle/`. La migración
`0001_seed_catalogs.sql` crea los valores iniciales de los catálogos.

## Servidor MCP

El Worker expone un servidor MCP (Streamable HTTP) en `/mcp`. **No accede a la base de datos**: cada
herramienta llama a la API REST de `/api` dentro del propio Worker, así que usa la misma validación y las
mismas reglas de integridad que la web (`src/server/mcp.ts`).

**Crear un token:** en la web, `Configuración → Acceso MCP`. Elige un nombre y una caducidad (sin expiración,
7 días, 30, 90 o 1 año). El token se muestra **una sola vez**, junto con el comando de instalación. En la base de datos
solo se guarda su huella SHA-256 y un prefijo para reconocerlo en la lista; si lo pierdes, crea otro y revoca el anterior.
Un token caducado o revocado deja de funcionar al instante. Sin ningún token válido, `/mcp` responde 401.

**Instalar en Claude Code:**

```bash
claude mcp add --transport http crm-amz https://TU-WORKER.workers.dev/mcp \
  --header "Authorization: Bearer <token>"
```

Otros clientes: URL `/mcp` y cabecera `Authorization: Bearer <token>`.

**Herramientas (32):** resumen y opciones, leer/crear/editar en tipos de contacto, canales, etapas, agencias, leads, mensajes y
seguimientos, filtros especiales (te toca responder, leads sin movimiento) y borrado (`crm_delete_*`: lead, mensaje, seguimiento,
agencia, etapa, tipo de contacto y canal). Las ediciones son parciales. El borrado respeta las reglas de la tabla anterior.
El MCP no puede crear ni revocar tokens: eso solo se hace desde la web.

## Puesta en marcha en local

Requisitos: Node.js 22.23 o superior.

```bash
npm install
npm run db:migrate:local   # crea la base de datos D1 local en .wrangler/
npm run dev                # http://localhost:4321
```

En local no se pide contraseña mientras no exista `.dev.vars`. Para probar el inicio de sesión,
copia `.dev.vars.example` como `.dev.vars`.

Para probar la versión compilada con el runtime de Workers: `npm run preview` (http://localhost:8787).

## Cambiar el modelo de datos

1. Edita `src/server/db/schema.ts`.
2. Genera la migración con `npm run db:generate`.
3. Aplícala en local con `npm run db:migrate:local`, y en producción con `npm run db:migrate:remote`.

## Despliegue en Cloudflare

```bash
npx wrangler login
npx wrangler d1 create crm-amz          # copia el database_id en wrangler.jsonc
npx wrangler secret put AUTH_PASSWORD   # contraseña para entrar al CRM
npx wrangler secret put AUTH_USER       # opcional; por defecto «admin»
npm run deploy                          # compila, aplica migraciones remotas y despliega
```

El acceso al MCP no usa esa contraseña: se gestiona con tokens desde la web (ver «Servidor MCP»).

Sin `AUTH_PASSWORD`, el Worker desplegado responde 503 y no enseña ningún dato. Si prefieres el inicio de sesión
de Cloudflare, puedes poner delante Cloudflare Access.

Si cambias `wrangler.jsonc`, regenera los tipos con `npm run cf-typegen`.

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo de Astro (con D1 local) |
| `npm run build` | Compila el Worker en `dist/` |
| `npm run preview` | Compila y ejecuta con `wrangler dev` |
| `npm run check` | Comprobación de tipos de Astro y TypeScript |
| `npm run db:generate` | Genera una migración a partir del esquema |
| `npm run db:migrate:local` | Aplica las migraciones a la D1 local |
| `npm run db:migrate:remote` | Aplica las migraciones a la D1 de producción |
| `npm run deploy` | Compila, migra en remoto y despliega |

## API

Todas las rutas aceptan y devuelven JSON. Los errores tienen la forma `{ "error": "...", "fields": { "campo": "mensaje" } }`.

| Recurso | Rutas |
| --- | --- |
| Catálogos | `GET/POST /api/contact-types`, `GET/PUT/DELETE /api/contact-types/:id` (igual para `channels`, `stages` y `companies`) |
| Leads | `GET /api/leads?q=&stageId=&contactTypeId=&channelId=&companyId=`, `POST /api/leads`, `GET/PUT/DELETE /api/leads/:id`, `PATCH /api/leads/:id/stage` |
| Mensajes | `GET/POST /api/leads/:id/messages`, `PUT/DELETE /api/messages/:id` |
| Seguimientos | `GET/POST /api/leads/:id/follow-ups`, `GET /api/follow-ups` (pendientes), `PUT/DELETE /api/follow-ups/:id` |
| Inicio | `GET /api/dashboard` |
| Tokens MCP | `GET/POST /api/mcp-tokens`, `DELETE /api/mcp-tokens/:id` (el token en claro solo se devuelve al crearlo) |
| Otros | `GET /api/leads/stale?days=`, `GET /api/messages/:id`, `GET /api/follow-ups/:id` |
