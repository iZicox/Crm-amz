-- Datos de prueba ficticios (nombres y perfiles inventados). Todos llevan «[DEMO]» al inicio
-- de las notas para poder borrarlos con db/clean-demo.sql sin tocar tus datos reales.
-- Las fechas son relativas a hoy, así que siempre hay seguimientos vencidos, de hoy y futuros.

INSERT INTO companies (name, website, linkedin_url, notes) VALUES
  ('Norte Commerce (demo)', 'https://nortecommerce.example', 'https://www.linkedin.com/company/demo-norte-commerce', '[DEMO] Agencia de Amazon Ads y catálogo. Trabaja con marcas de hogar.'),
  ('Prime Growth Agency (demo)', 'https://primegrowth.example', NULL, '[DEMO] Agencia mediana, mercados ES/DE/IT. Busca perfiles junior de cuentas.'),
  ('Cuenta Clara (demo)', NULL, 'https://www.linkedin.com/company/demo-cuenta-clara', '[DEMO] Boutique de gestión de cuentas Seller Central.');

INSERT INTO leads (full_name, headline, profile_url, location, notes, contact_type_id, company_id, channel_id, stage_id, created_at, updated_at) VALUES
  ('Laura Gómez (demo)', 'Fundadora en Norte Commerce', 'https://www.linkedin.com/in/demo-laura-gomez', 'Madrid, España',
   '[DEMO] Publica casos sobre PPC. Conectamos tras comentar su post.',
   (SELECT id FROM contact_types WHERE name='Responsable de agencia'), (SELECT id FROM companies WHERE name='Norte Commerce (demo)'),
   (SELECT id FROM channels WHERE name='LinkedIn'), (SELECT id FROM stages WHERE name='Conversación abierta'),
   strftime('%Y-%m-%dT%H:%M:%SZ','now','-12 days'), strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 days')),
  ('Javier Ortega (demo)', 'Head of Operations · Prime Growth Agency', 'https://www.linkedin.com/in/demo-javier-ortega', 'Barcelona, España',
   '[DEMO] Aceptó la invitación, aún no he escrito el primer mensaje.',
   (SELECT id FROM contact_types WHERE name='Empleado de agencia'), (SELECT id FROM companies WHERE name='Prime Growth Agency (demo)'),
   (SELECT id FROM channels WHERE name='LinkedIn'), (SELECT id FROM stages WHERE name='Conectado'),
   strftime('%Y-%m-%dT%H:%M:%SZ','now','-6 days'), strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 days')),
  ('Marta Ruiz (demo)', 'Gestora de cuentas Amazon freelance', 'https://www.linkedin.com/in/demo-marta-ruiz', 'Valencia, España',
   '[DEMO] Lleva 6 marcas en solitario. Posible colaboración en picos de campaña.',
   (SELECT id FROM contact_types WHERE name='Gestor autónomo'), NULL,
   (SELECT id FROM channels WHERE name='LinkedIn'), (SELECT id FROM stages WHERE name='Reunión agendada'),
   strftime('%Y-%m-%dT%H:%M:%SZ','now','-20 days'), strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 days')),
  ('Daniel Vega (demo)', 'Seller Central & Vendor Specialist', 'https://www.linkedin.com/in/demo-daniel-vega', 'Sevilla, España',
   '[DEMO] Compañero del curso, grupo de la comunidad privada.',
   (SELECT id FROM contact_types WHERE name='Compañero del curso'), NULL,
   (SELECT id FROM channels WHERE name='Comunidad del curso'), (SELECT id FROM stages WHERE name='Invitación enviada'),
   strftime('%Y-%m-%dT%H:%M:%SZ','now','-9 days'), strftime('%Y-%m-%dT%H:%M:%SZ','now','-9 days')),
  ('Sofía Marín (demo)', 'Directora de cuentas · Cuenta Clara', 'https://www.linkedin.com/in/demo-sofia-marin', 'Bilbao, España',
   '[DEMO] Respondió que ahora mismo no buscan a nadie. Retomar en 2 meses.',
   (SELECT id FROM contact_types WHERE name='Responsable de agencia'), (SELECT id FROM companies WHERE name='Cuenta Clara (demo)'),
   (SELECT id FROM channels WHERE name='LinkedIn'), (SELECT id FROM stages WHERE name='Descartado'),
   strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 days'), strftime('%Y-%m-%dT%H:%M:%SZ','now','-14 days')),
  ('Andrés Bravo (demo)', 'Amazon PPC Consultant', 'https://www.linkedin.com/in/demo-andres-bravo', 'Málaga, España',
   '[DEMO] Encontrado en una búsqueda de LinkedIn. Pendiente de enviar invitación.',
   (SELECT id FROM contact_types WHERE name='Gestor autónomo'), NULL,
   (SELECT id FROM channels WHERE name='LinkedIn'), (SELECT id FROM stages WHERE name='Por contactar'),
   strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 days'), strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 days')),
  ('Elena Prieto (demo)', 'Account Manager en Prime Growth Agency', 'https://www.linkedin.com/in/demo-elena-prieto', 'Madrid, España',
   '[DEMO] Escribió ella primero tras ver mi publicación. Toca contestar.',
   (SELECT id FROM contact_types WHERE name='Empleado de agencia'), (SELECT id FROM companies WHERE name='Prime Growth Agency (demo)'),
   (SELECT id FROM channels WHERE name='LinkedIn'), (SELECT id FROM stages WHERE name='Conversación abierta'),
   strftime('%Y-%m-%dT%H:%M:%SZ','now','-4 days'), strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 days'));

INSERT INTO messages (lead_id, channel_id, direction, sent_at, content) VALUES
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-laura-gomez'), (SELECT id FROM channels WHERE name='LinkedIn'), 'sent', strftime('%Y-%m-%dT%H:%M','now','-12 days'), 'Hola Laura, me gustó tu post sobre estructura de campañas SP. Estoy empezando como gestor de cuentas y me encantaría seguir tu trabajo. ¿Conectamos?'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-laura-gomez'), (SELECT id FROM channels WHERE name='LinkedIn'), 'received', strftime('%Y-%m-%dT%H:%M','now','-10 days'), '¡Gracias, Laura! Encantada de conectar. ¿Qué experiencia tienes con Seller Central?'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-laura-gomez'), (SELECT id FROM channels WHERE name='LinkedIn'), 'sent', strftime('%Y-%m-%dT%H:%M','now','-9 days'), 'He llevado cuentas de práctica del curso: catálogo, listings y PPC básico. Busco colaborar en proyectos reales con supervisión.'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-laura-gomez'), (SELECT id FROM channels WHERE name='LinkedIn'), 'received', strftime('%Y-%m-%dT%H:%M','now','-1 days'), 'Podemos hablar la semana que viene. Te paso mi calendario.'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-marta-ruiz'), (SELECT id FROM channels WHERE name='LinkedIn'), 'sent', strftime('%Y-%m-%dT%H:%M','now','-20 days'), 'Hola Marta, veo que gestionas varias marcas sola. Yo busco experiencia real y puedo apoyarte en tareas operativas. ¿Te encaja una llamada corta?'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-marta-ruiz'), (SELECT id FROM channels WHERE name='LinkedIn'), 'received', strftime('%Y-%m-%dT%H:%M','now','-17 days'), 'Hola, puede ser interesante. Cuéntame qué sabes hacer.'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-marta-ruiz'), (SELECT id FROM channels WHERE name='LinkedIn'), 'sent', strftime('%Y-%m-%dT%H:%M','now','-16 days'), 'Optimización de fichas, A+ content, reporting de ventas y PPC básico. Te mando mis casos prácticos.'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-marta-ruiz'), (SELECT id FROM channels WHERE name='LinkedIn'), 'received', strftime('%Y-%m-%dT%H:%M','now','-2 days'), 'Perfecto, quedamos por videollamada el jueves.'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-daniel-vega'), (SELECT id FROM channels WHERE name='Comunidad del curso'), 'sent', strftime('%Y-%m-%dT%H:%M','now','-9 days'), 'Hola Daniel, soy compañero del curso. Me gustaría intercambiar experiencias y ver si podemos colaborar en algún proyecto.'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-sofia-marin'), (SELECT id FROM channels WHERE name='LinkedIn'), 'sent', strftime('%Y-%m-%dT%H:%M','now','-30 days'), 'Hola Sofía, ¿tenéis necesidad de apoyo junior en cuentas?'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-sofia-marin'), (SELECT id FROM channels WHERE name='LinkedIn'), 'received', strftime('%Y-%m-%dT%H:%M','now','-14 days'), 'Gracias por escribir, ahora mismo no buscamos a nadie.'),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-elena-prieto'), (SELECT id FROM channels WHERE name='LinkedIn'), 'received', strftime('%Y-%m-%dT%H:%M','now','-1 days'), 'Hola, vi tu publicación sobre Brand Analytics. ¿Has trabajado con informes de búsqueda?');

INSERT INTO follow_ups (lead_id, due_date, description, completed_at) VALUES
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-laura-gomez'), date('now','+2 days'), 'Enviar disponibilidad para la llamada', NULL),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-javier-ortega'), date('now','-1 days'), 'Escribir el primer mensaje tras aceptar la invitación', NULL),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-marta-ruiz'), date('now'), 'Preparar casos prácticos para la videollamada', NULL),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-daniel-vega'), date('now','+1 days'), 'Recordatorio amable si no responde en la comunidad', NULL),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-sofia-marin'), date('now','+45 days'), 'Retomar contacto en 2 meses', NULL),
  ((SELECT id FROM leads WHERE profile_url='https://www.linkedin.com/in/demo-marta-ruiz'), date('now','-10 days'), 'Enviar casos prácticos', strftime('%Y-%m-%dT%H:%M:%SZ','now','-10 days'));
