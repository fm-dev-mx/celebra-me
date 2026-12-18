/**
 * Informal "tú" forms that must not appear in invitation, demo-invitation and guest copy (those
 * keep "usted"). The marketing site speaks "tú"; `ustedFormPattern` below guards it.
 * Ambiguous forms shared with the "usted" present tense are intentionally not listed.
 */
const TU_FORMS = [
	'tú',
	'tu',
	'tus',
	'te',
	'ti',
	'contigo',
	'invitarte',
	'puedes',
	'puedas',
	'quieres',
	'sabes',
	'tienes',
	'necesitas',
	'estás',
	'recibes',
	'prefieres',
	'compartes',
	'envías',
	'agregas',
	'eliges',
	'elige',
	'escribe',
	'cuéntanos',
	'déjanos',
	'escríbenos',
	'contáctanos',
];

/** Word boundaries that also treat accented letters as word characters. */
export const tuFormPattern = new RegExp(
	`(?<![\\p{L}\\p{N}_])(${TU_FORMS.join('|')})(?![\\p{L}\\p{N}_])`,
	'iu',
);

/**
 * Formal "usted" forms that must not appear in marketing copy (landing, legal pages, lead form),
 * which speaks "tú". Forms shared with third-person copy («puede», «tiene», «su») are not listed.
 */
const USTED_FORMS = [
	'usted',
	'ustedes',
	'pague',
	'elija',
	'baje',
	'abra',
	'deslice',
	'explore',
	'conozca',
	'vea',
	'pruebe',
	'apruebe',
	'escriba',
	'intente',
	'consulte',
	'descargue',
	'importe',
	'organice',
	'escríbanos',
	'cuéntenos',
	'contáctenos',
	'permítanos',
];

export const ustedFormPattern = new RegExp(
	`(?<![\\p{L}\\p{N}_])(${USTED_FORMS.join('|')})(?![\\p{L}\\p{N}_])`,
	'iu',
);
