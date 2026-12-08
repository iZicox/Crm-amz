-- Borra los datos de prueba de db/seed-demo.sql (los mensajes y seguimientos se borran en cascada).
DELETE FROM leads WHERE notes LIKE '[DEMO]%';
DELETE FROM companies WHERE notes LIKE '[DEMO]%';
