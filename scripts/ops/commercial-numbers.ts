/**
 * Reads the commercial figures of the dashboard through `GET /api/agent/commercial`, without a
 * session. The key comes from `.env.e2e.local` (written by `pnpm ops:numbers:key`), travels only in
 * the Authorization header to a fixed address, and is never printed.
 *
 * Usage: pnpm ops:numbers [--env production|preview] [--json]
 */
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import type { AgentCommercial } from '../../src/lib/commercial/agent-commercial.server.ts';
import { LEAD_LOST_REASON_LABELS } from '../../src/lib/commercial/lead-record.ts';
import { count, dateRange, money, shortDate } from '../../src/lib/commercial/numbers-text.ts';
import {
	buildCloudflareAccessHeaders,
	loadPlaywrightEnvironment,
} from '../playwright/preview-environment.ts';

export type NumbersEnvironment = 'production' | 'preview';

const TARGETS: Readonly<Record<NumbersEnvironment, { origin: string; keyName: string }>> = {
	production: {
		origin: 'https://www.celebra-me.com',
		keyName: 'AGENT_READ_TOKEN_PRODUCTION',
	},
	preview: {
		origin: 'https://celebra-me-preview.celebra-me-com.workers.dev',
		keyName: 'AGENT_READ_TOKEN_PREVIEW',
	},
};
const PATH = '/api/agent/commercial';
const TIMEOUT_MS = 30_000;
/** The form `ops:numbers:key` generates. Anything else could surface inside a header error. */
const KEY_PATTERN = /^[\w-]{32,}$/;

export const agentKeyName = (environment: NumbersEnvironment): string =>
	TARGETS[environment].keyName;

export function parseNumbersEnvironment(value: string | undefined): NumbersEnvironment {
	if (value === 'production' || value === 'preview') return value;
	throw new Error('--env debe ser production o preview.');
}

export function parseNumbersArgs(argv: readonly string[]) {
	const { values } = parseArgs({
		args: argv.filter((arg) => arg !== '--'),
		options: {
			env: { type: 'string', default: 'production' },
			json: { type: 'boolean', default: false },
		},
	});
	return { environment: parseNumbersEnvironment(values.env), json: values.json };
}

function explainStatus(status: number, environment: NumbersEnvironment): string {
	const renew = `Paco (el dueño) la renueva con: pnpm ops:numbers:key --env ${environment}`;
	if (status === 401) return `El sitio no aceptó la llave. ${renew}`;
	if (status === 404)
		return `La lectura está cerrada en ${environment}: falta publicar la ruta o su llave. ${renew}`;
	if (status === 429) return 'Demasiadas lecturas seguidas. Espere un minuto.';
	return `El sitio respondió ${status}.`;
}

export async function fetchNumbers(
	environment: NumbersEnvironment,
	env: NodeJS.ProcessEnv,
	fetcher: typeof fetch = fetch,
): Promise<AgentCommercial> {
	const { origin, keyName } = TARGETS[environment];
	const key = env[keyName]?.trim() ?? '';
	if (!KEY_PATTERN.test(key)) {
		throw new Error(
			`Falta ${keyName} en .env.e2e.local o no es válida. Paco (el dueño) la crea con: pnpm ops:numbers:key --env ${environment}`,
		);
	}
	const access = environment === 'preview' ? buildCloudflareAccessHeaders(env) : {};
	if (!access) {
		throw new Error(
			'Preview necesita CLOUDFLARE_ACCESS_CLIENT_ID y CLOUDFLARE_ACCESS_CLIENT_SECRET en .env.e2e.local.',
		);
	}
	// `manual`: following a redirect could hand the key to another site.
	const response = await fetcher(`${origin}${PATH}`, {
		headers: { ...access, Accept: 'application/json', Authorization: `Bearer ${key}` },
		redirect: 'manual',
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
		throw new Error('El sitio respondió con una redirección; no se sigue.');
	}
	if (!response.ok) throw new Error(explainStatus(response.status, environment));
	const body = (await response.json().catch(() => null)) as AgentCommercial | null;
	if (typeof body?.generatedAt !== 'string') {
		throw new Error('La respuesta no tiene la forma esperada.');
	}
	return body;
}

type Numbers = NonNullable<AgentCommercial['numbers']>;
type Range = Numbers['last4'];
type Ads = NonNullable<Range['ads']>;

const UNREAD = 'No se pudo leer.';

const adsText = (ads: Ads | null): string =>
	ads
		? `gasto ${money(ads.spend)} (${count(ads.spendDays)} días), conversaciones ${count(ads.conversations)}${ads.conversationsComplete ? '' : ' (incompletas)'}, costo por conversación ${money(ads.costPerConversation)}`
		: 'anuncios: no se pudieron leer';

function rangeLines(label: string, range: Range): string[] {
	const { leads, orders } = range;
	const reasons = leads?.lostByReason
		.map((entry) => `${LEAD_LOST_REASON_LABELS[entry.reason]} ${count(entry.count)}`)
		.join(', ');
	return [
		`${label} (${dateRange(range.startDate, range.endDate)})`,
		`  ${adsText(range.ads)}`,
		leads
			? `  interesados calificados ${count(leads.qualified)}, perdidos ${count(leads.lost)}${reasons ? ` (${reasons})` : ''}`
			: '  interesados: no se pudieron leer',
		orders
			? `  pedidos ${count(orders.confirmed)} (de Meta ${count(orders.fromMeta)}, sin origen ${count(orders.unknownSource)}), venta ${money(orders.revenue)}, cobrado ${money(orders.collected)}, costo por pedido ${money(range.costPerOrder)}`
			: '  pedidos: no se pudieron leer',
	];
}

function numbersLines(numbers: Numbers): string[] {
	const { month, campaigns, attention } = numbers;
	return [
		...rangeLines('Últimas 4 semanas', numbers.last4),
		...rangeLines('4 semanas anteriores', numbers.previous4),
		...numbers.weeks.flatMap((week) => rangeLines('Semana', week)),
		'',
		'Campañas de las últimas 4 semanas',
		...(campaigns?.map(
			(item) => `  ${item.name ?? 'Sin nombre'} (${item.id}): ${adsText(item)}`,
		) ?? [`  ${UNREAD}`]),
		`Último día con gasto: ${numbers.lastSpendDate ? shortDate(numbers.lastSpendDate) : 'Sin dato'}`,
		month
			? `Mes en curso: ${count(month.count)} ventas, venta ${money(month.revenue)}, cobrado ${money(month.collected)}, descuentos ${money(month.discounts)}, promedio ${money(month.averageTicket)}`
			: `Mes en curso: ${UNREAD}`,
		'',
		'Avisos',
		...(attention.length ? attention.map(({ title }) => `  ${title}`) : ['  Ninguno']),
		`  Envíos a Meta sin confirmar: ${count(numbers.failedDeliveries)}`,
	];
}

function demoLines(demos: NonNullable<AgentCommercial['demos']>): string[] {
	return [
		`Periodo: ${dateRange(demos.startDate, demos.endDate)}`,
		`Sitio: ${count(demos.site.sessions)} sesiones, ${count(demos.site.demoSessions)} vieron un demo, ${count(demos.site.whatsappSessions)} tocaron WhatsApp`,
		...demos.items.map((item) => {
			const opened = item.opened
				? `${count(item.opened.sessions)} de ${count(item.opened.of)}`
				: 'Sin dato';
			return `  ${item.title} (${item.href}): vistas ${count(item.views)}, abrieron ${opened}, WhatsApp ${count(item.contacted)}`;
		}),
	];
}

const deliveryLines = (delivery: NonNullable<AgentCommercial['delivery']>): string[] => [
	`Modo ${delivery.mode}, estado ${delivery.status}`,
	`En espera ${count(delivery.waiting)}, fallidas ${count(delivery.failed)}, sin confirmar ${count(delivery.unconfirmed)}, fallas antiguas ${count(delivery.olderFailures)}`,
	`Reintentos programados ${count(delivery.scheduledRetries)}, envíos atorados ${count(delivery.expiredClaims)}`,
	`Anticipos sin evento ${count(delivery.depositsWithoutEvent)}, liquidaciones sin evento ${count(delivery.settlementsWithoutEvent)}`,
];

export function formatNumbers(data: AgentCommercial, environment: NumbersEnvironment): string {
	return [
		`Cifras de Celebra-me · ${environment} · ${data.generatedAt}`,
		'',
		'SEMANAS',
		...(data.numbers ? numbersLines(data.numbers) : [UNREAD]),
		'',
		'DEMOS',
		...(data.demos ? demoLines(data.demos) : [UNREAD]),
		'',
		'ENTREGAS A META',
		...(data.delivery ? deliveryLines(data.delivery) : [UNREAD]),
	].join('\n');
}

async function main(): Promise<void> {
	const { environment, json } = parseNumbersArgs(process.argv.slice(2));
	const env = { ...process.env };
	loadPlaywrightEnvironment({ env });
	const data = await fetchNumbers(environment, env);
	console.log(json ? JSON.stringify(data, null, 2) : formatNumbers(data, environment));
}

if (process.argv[1] && basename(process.argv[1]) === 'commercial-numbers.ts') {
	main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'No se pudieron leer las cifras.');
		process.exitCode = 1;
	});
}
