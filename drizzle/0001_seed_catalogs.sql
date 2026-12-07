-- Valores iniciales de los catálogos. Se pueden editar o borrar desde la sección «Configuración».
INSERT INTO `contact_types` (`name`, `description`) VALUES
  ('Responsable de agencia', 'Fundador, socio o director de una agencia de servicios de Amazon'),
  ('Empleado de agencia', 'Account manager, PPC u otro perfil que trabaja dentro de una agencia'),
  ('Gestor autónomo', 'Gestor de cuentas de Amazon que trabaja por su cuenta'),
  ('Compañero del curso', 'Persona de la comunidad privada del curso de Amazon');
--> statement-breakpoint
INSERT INTO `channels` (`name`, `description`) VALUES
  ('LinkedIn', 'Invitaciones y mensajes por LinkedIn'),
  ('Comunidad del curso', 'Comunidad privada del curso de Amazon'),
  ('Correo electrónico', NULL),
  ('Otro', NULL);
--> statement-breakpoint
INSERT INTO `stages` (`name`, `position`, `is_closed`) VALUES
  ('Por contactar', 1, 0),
  ('Invitación enviada', 2, 0),
  ('Conectado', 3, 0),
  ('Conversación abierta', 4, 0),
  ('Reunión agendada', 5, 0),
  ('Colaborando', 6, 1),
  ('Descartado', 7, 1);
