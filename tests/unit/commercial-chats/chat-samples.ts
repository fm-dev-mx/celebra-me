/** Invented chats, as each phone writes them. Nobody here is a real customer. */
const NBSP = '\u00a0';
const NARROW = '\u202f';
const LRM = '\u200e';

/** Android, 12 hours, no-break space in «p. m.», contact without a name saved. */
export const ANDROID_CHAT = [
	`12/10/26, 3:40${NARROW}p.${NBSP}m. - Los mensajes y las llamadas están cifrados de extremo a extremo. Solo las personas en este chat pueden leerlos.`,
	`12/10/26, 3:40${NARROW}p.${NBSP}m. - +52 667 555 0101: Hola, vengo por A07. ¿Qué precio tiene?`,
	`12/10/26, 3:41${NARROW}p.${NBSP}m. - Celebra-me: ¡Hola! Con gusto.`,
	'La fecha de tu evento:',
	'¿cuál es?',
	`12/10/26, 3:55${NARROW}p.${NBSP}m. - +52 667 555 0101: PTT-20261012-WA0003.opus (archivo adjunto)`,
	`12/10/26, 3:56${NARROW}p.${NBSP}m. - +52 667 555 0101: Me gustan los colores rosa`,
	'y dorado, folio CM-PRUEB1',
	`12/10/26, 4:00${NARROW}p.${NBSP}m. - Celebra-me: Te paso con un asesor para ayudarte mejor.`,
	`12/10/26, 4:02${NARROW}p.${NBSP}m. - +52 667 555 0101: Gracias, espero`,
	`13/10/26, 9:15${NARROW}a.${NBSP}m. - Celebra-me: Hola, soy del equipo. ¿Viste la demo?`,
	'',
].join('\n');

/** iPhone, 24 hours, seconds, CRLF, marks of direction and a saved contact. */
export const IPHONE_CHAT = [
	`\ufeff[05/11/2026, 18:20:01] Ana Prueba: ${LRM}Los mensajes y las llamadas están cifrados de extremo a extremo.`,
	'[05/11/2026, 18:20:10] Ana Prueba: Buenas tardes, me recomendó una amiga. ¿Tienen demos de baby shower?',
	'[05/11/2026, 18:21:44] Celebra-me: ¡Claro! Mira: https://www.celebra-me.com/demos',
	`${LRM}[05/11/2026, 18:30:00] Ana Prueba: ${LRM}audio omitido`,
	'[05/11/2026, 18:31:00] Ana Prueba: El link de la demo no abre',
	'[05/11/2026, 18:32:00] Celebra-me: Te paso con un asesor.',
	'[05/11/2026, 18:40:00] Ana Prueba: Es para el 10 de noviembre',
].join('\r\n');

export const AFTER_THE_CHATS = new Date('2026-12-22T18:00:00Z');
