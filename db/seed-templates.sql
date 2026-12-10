-- Plantillas de mensajes de ejemplo (opcional). No se aplica sola: npm run db:seed-templates:local | :remote
-- Se pueden editar o borrar después en Configuración → Plantillas de mensajes.
-- El canal se busca por nombre; si no existe, la plantilla queda sin canal. Si ya hay una plantilla
-- con el mismo nombre, no se toca (INSERT OR IGNORE).
INSERT OR IGNORE INTO `message_templates` (`name`, `content`, `channel_id`) VALUES
  (
    'Invitación LinkedIn a agencias',
    'Hola {nombre_pila}, soy gestor de cuentas de Amazon y sigo el trabajo de {agencia}. Me encantaría conectar y aprender de cómo trabajáis con vuestros clientes.',
    (SELECT `id` FROM `channels` WHERE `name` = 'LinkedIn')
  ),
  (
    'Tras aceptar la invitación',
    'Gracias por aceptar, {nombre_pila}. Estoy empezando como gestor de cuentas de Amazon (catálogo, publicidad y gestión de la cuenta) y busco colaborar con agencias y gestores como tú, por ejemplo apoyando en picos de trabajo o en tareas concretas. ¿Te encajaría una llamada de 15 minutos para conocernos?

Si no es el momento, dímelo sin problema y no vuelvo a escribirte.',
    (SELECT `id` FROM `channels` WHERE `name` = 'LinkedIn')
  ),
  (
    'Compañero del curso',
    '¡Hola {nombre_pila}! Te vi en la comunidad del curso. Yo también me estoy formando como gestor de cuentas de Amazon y me gustaría compartir experiencias o colaborar en algún proyecto. ¿Te apetece que hablemos?',
    (SELECT `id` FROM `channels` WHERE `name` = 'Comunidad del curso')
  ),
  (
    'Seguimiento (una sola vez)',
    'Hola {nombre_pila}, te escribo de nuevo por si se perdió mi mensaje anterior. Sigo interesado en colaborar si en algún momento necesitáis apoyo. Si no es el caso, no te preocupes: no volveré a escribirte.',
    NULL
  );
