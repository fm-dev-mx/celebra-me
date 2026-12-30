/** Server-only: the texts that one tap writes in a reply. It reads every demo, so no island imports it. */
import {
	formatMxn,
	getActiveCampaign,
	getCatalogPackage,
	getPackagePrice,
	PROMO_CURRENCY,
} from '@/data/promo-campaign.data';
import { DEMO_INVITATIONS } from '@/invitations/demos';
import type { ReadyReply } from '@/lib/whatsapp/inbox-view';

const SITE_ORIGIN = 'https://www.celebra-me.com';
const NO_DEPOSIT = 'Sin anticipo: pagas al verla terminada.';

/** One demo per event, as `docs/operations/whatsapp-agent.md` lists them. */
const DEMOS: ReadonlyArray<{ id: string; label: string; event: string; slug: string }> = [
	{ id: 'xv', label: 'Demo XV', event: 'XV años', slug: 'demo-xv-celestial-blue' },
	{ id: 'boda', label: 'Demo boda', event: 'boda', slug: 'demo-brisa' },
	{
		id: 'bautizo',
		label: 'Demo bautizo',
		event: 'bautizo',
		slug: 'demo-bautizo-angelic-presence',
	},
	{
		id: 'comunion',
		label: 'Demo comunión',
		event: 'primera comunión',
		slug: 'demo-primera-comunion-angelic-presence',
	},
	{
		id: 'cumple',
		label: 'Demo cumpleaños',
		event: 'cumpleaños',
		slug: 'demo-cumple-luxury-hacienda',
	},
	{
		id: 'graduacion',
		label: 'Demo graduación',
		event: 'graduación',
		slug: 'demo-graduacion-siguiente-capitulo',
	},
];

const blocks = (...parts: string[]): string => parts.join('\n\n');

function priceReply(now: Date): string {
	const campaign = getActiveCampaign(now);
	const { id, name, regularPrice } = getCatalogPackage('completa');
	const price = getPackagePrice(id, campaign);
	const line =
		campaign && price < regularPrice
			? `La *${name}* está en promoción a ${formatMxn(price)} ${PROMO_CURRENCY} hasta el ${campaign.endLabel} (precio regular ${formatMxn(regularPrice)}).`
			: `La *${name}* cuesta ${formatMxn(price)} ${PROMO_CURRENCY}.`;
	return blocks(line, NO_DEPOSIT);
}

const START_REPLY = blocks(
	'Es muy sencillo:',
	[
		'1. Eliges un estilo que te guste o nos cuentas tu idea.',
		'2. Nos das los datos de tu evento, como nombres, fecha y lugar.',
		'3. Nos mandas tus fotos, si quieres incluirlas.',
	].join('\n'),
	'Un diseñador la crea contigo y tú la apruebas antes de pagar.',
);

function demoReply(event: string, slug: string): string {
	const demo = DEMO_INVITATIONS.find((candidate) => candidate.slug === slug);
	if (!demo?.routeSlug) throw new Error(`Missing demo with a short route: ${slug}`);
	const { title, description } = demo.showroom;
	return blocks(
		`¡Con mucho gusto! Te comparto un ejemplo para ${event} ✨`,
		`*${title}* — ${description}\n${SITE_ORIGIN}/${demo.routeSlug}`,
		'Ábrela con calma y me cuentas qué te parece.',
	);
}

/** Today's price and each demo, in the words the customer reads («tú»). */
export function buildReadyReplies(now: Date = new Date()): ReadyReply[] {
	return [
		{ id: 'precio', label: 'Precio', text: priceReply(now) },
		{ id: 'empezar', label: 'Para empezar', text: START_REPLY },
		...DEMOS.map(({ id, label, event, slug }) => ({
			id: `demo-${id}`,
			label,
			text: demoReply(event, slug),
		})),
	];
}
