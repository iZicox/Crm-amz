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
- **Plantillas de mensajes** (`Configuración → Plantillas de mensajes`): textos reutilizables con marcadores
  `{nombre}`, `{nombre_pila}`, `{agencia}`, `{cargo}` y `{ubicacion}`. Al registrar un mensaje en la ficha de un lead
  eliges una plantilla y el texto se rellena con sus datos. Si al lead le falta un dato, el marcador se queda visible
  para que lo completes a mano. Cada plantilla muestra cuántas veces la has usado y cuántos leads respondieron después,
  para saber qué texto funciona mejor. Un marcador mal escrito (por ejemplo `{nombr}`) se avisa al guardarla.
- **Exportar a CSV**: leads (con los filtros del listado), mensajes, seguimientos, agencias y plantillas, desde
  `Leads → Exportar CSV` o `Configuración → Importar y exportar`.
- **Importar leads desde CSV** (`Leads → Importar CSV`):
  1. Descarga la plantilla, que trae las columnas y una fila de ejemplo con tus valores reales.
  2. Rellénala en Excel o Google Sheets y súbela.
  3. Revisa el informe fila a fila: qué entra, qué tiene errores y qué está duplicado.
  4. Confirma. Nada se guarda hasta que confirmas.

  Más detalles de la importación:
  - Las agencias que no existan se crean solas. Los tipos, canales y etapas nuevos solo se crean si marcas la opción.
  - Se omiten las filas cuya URL de perfil ya está en el CRM, y se avisa si un nombre ya existe.
  - Acepta `;` o `,` como separador, UTF-8 o el formato de Excel (Windows-1252), y un archivo exportado por el propio
    CRM (la columna `id` se ignora). Admite un máximo de 200 filas y 1 MB por archivo.

## Modelo de datos (tercera forma normal)

```
contact_types (id, name UNIQUE, description)
channels      (id, name UNIQUE, description)
stages        (id, name UNIQUE, position, is_closed)
companies     (id, name UNIQUE, website, linkedin_url, notes)

leads         (id, full_name, headline, profile_url UNIQUE, location, notes,
               contact_type_id → contact_types, company_id → companies (opcional),
               channel_id → channels, stage_id → stages)
message_templates (id, name UNIQUE, content, channel_id → channels (opcional))
messages      (id, lead_id → leads, channel_id → channels, template_id → message_templates (opcional),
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
    seguimiento, las métricas del inicio y las estadísticas de cada plantilla (usos, leads contactados y leads que
    respondieron) se calculan con consultas.
  - Un mensaje guarda su propio texto final, tal como se envió, y una referencia opcional a la plantilla de la que
    salió. Ese texto es un dato del mensaje, no se deriva de la plantilla: si editas la plantilla después, los mensajes
    ya registrados no cambian.
  - El CSV es solo un formato de intercambio. Al importar, cada nombre de tipo, canal, etapa y agencia se convierte
    en su clave ajena; no se guarda texto duplicado.

Reglas de integridad:

| Acción | Resultado |
| --- | --- |
| Borrar un lead | Se borran también sus mensajes y seguimientos (`ON DELETE CASCADE`) |
| Borrar una agencia | Sus contactos se quedan sin agencia (`ON DELETE SET NULL`) |
| Borrar una plantilla | Los mensajes se conservan y solo pierden el vínculo con ella (`ON DELETE SET NULL`) |
| Borrar un canal usado como canal de una plantilla | La plantilla queda sin canal (`ON DELETE SET NULL`) |
| Borrar un tipo, canal o etapa en uso | Se impide (`ON DELETE RESTRICT`) y la app explica por qué |
| Registrar dos leads con la misma URL de perfil | Se impide |
| Repetir nombre en un catálogo o agencia | Se impide |

El esquema está en `src/server/db/schema.ts` y las migraciones SQL en `drizzle/`. La migración
`0001_seed_catalogs.sql` crea los valores iniciales de los catálogos. Hay cuatro plantillas de ejemplo opcionales en
`db/seed-templates.sql`, que se cargan con `npm run db:seed-templates:local` (o `:remote`).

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

**Herramientas (41):**
- Resumen y opciones.
- Leer, crear y editar en tipos de contacto, canales, etapas, agencias, leads, mensajes, seguimientos y plantillas.
- Filtros especiales: te toca responder y leads sin movimiento.
- Plantillas: `crm_render_message_template` rellena una plantilla con los datos de un lead sin guardar nada, y
  `crm_create_message` acepta su `templateId`.
- CSV:
  - `crm_export_csv` exporta cualquier tabla.
  - `crm_get_import_format` describe el formato de importación.
  - `crm_import_leads_csv` revisa por defecto (`dryRun`) y solo importa cuando se llama con `dryRun: false`.
- Borrado (`crm_delete_*`): lead, mensaje, seguimiento, agencia, etapa, tipo de contacto, canal y plantilla.

Las ediciones son parciales. El borrado respeta las reglas de la tabla anterior.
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
| `npm run db:reset:local` / `:remote` | Vacía todas las tablas y reinicia los ids (irreversible: exporta antes) |
| `npm run db:seed-catalogs:local` / `:remote` | Vuelve a crear los catálogos iniciales tras un reset |
| `npm run db:seed-templates:local` / `:remote` | Carga las plantillas de mensajes de ejemplo |
| `npm run deploy` | Compila, migra en remoto y despliega |

## API

Todas las rutas aceptan y devuelven JSON, salvo las de exportación y la plantilla de importación, que devuelven CSV.
Los errores tienen la forma `{ "error": "...", "fields": { "campo": "mensaje" } }`.

| Recurso | Rutas |
| --- | --- |
| Catálogos | `GET/POST /api/contact-types`, `GET/PUT/DELETE /api/contact-types/:id` (igual para `channels`, `stages` y `companies`) |
| Leads | `GET /api/leads?q=&stageId=&contactTypeId=&channelId=&companyId=`, `POST /api/leads`, `GET/PUT/DELETE /api/leads/:id`, `PATCH /api/leads/:id/stage` |
| Mensajes | `GET/POST /api/leads/:id/messages`, `PUT/DELETE /api/messages/:id` (campo opcional `templateId`) |
| Plantillas | `GET/POST /api/message-templates`, `GET/PUT/DELETE /api/message-templates/:id`, `POST /api/message-templates/:id/render` `{ leadId }` |
| Exportar | `GET /api/export/{leads,messages,follow-ups,companies,templates}` (los leads aceptan los filtros del listado) |
| Importar | `GET /api/import/leads/format`, `GET /api/import/leads/template`, `POST /api/import/leads` `{ csv, dryRun = true, createMissingCatalogs = false }` |
| Seguimientos | `GET/POST /api/leads/:id/follow-ups`, `GET /api/follow-ups` (pendientes), `PUT/DELETE /api/follow-ups/:id` |
| Inicio | `GET /api/dashboard` |
| Tokens MCP | `GET/POST /api/mcp-tokens`, `DELETE /api/mcp-tokens/:id` (el token en claro solo se devuelve al crearlo) |
| Otros | `GET /api/leads/stale?days=`, `GET /api/messages/:id`, `GET /api/follow-ups/:id` |
