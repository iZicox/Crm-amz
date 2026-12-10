-- Vacía TODAS las tablas de datos y reinicia los IDs (AUTOINCREMENT) desde 1.
-- No borra las tablas ni el historial de migraciones. Es irreversible: haz antes una copia con
--   wrangler d1 export crm-amz --remote --output copia.sql
-- Primero las tablas hijas, para respetar las claves ajenas.
DELETE FROM messages;
DELETE FROM message_templates;
DELETE FROM follow_ups;
DELETE FROM leads;
DELETE FROM companies;
DELETE FROM mcp_tokens;
DELETE FROM stages;
DELETE FROM channels;
DELETE FROM contact_types;
DELETE FROM sqlite_sequence;
