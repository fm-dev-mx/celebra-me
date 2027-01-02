/** @jest-environment node */
import type { APIContext } from 'astro';

jest.mock('@/lib/server/env', () => ({ getEnv: jest.fn() }));
jest.mock('@/lib/commercial/demo-inventory.server', () => ({ loadDemoLinks: jest.fn() }));
jest.mock('@/lib/commercial/weekly-funnel.server', () => ({ loadCommercialNumbers: jest.fn() }));
jest.mock('@/lib/tracking/meta-delivery.server', () => ({ loadMetaDelivery: jest.fn() }));
jest.mock('@/lib/tracking/demo-conversion-report.server', () => ({
	DEMO_REPORT_DAYS: 30,
	loadDemoReport: jest.fn(),
}));

import { loadDemoLinks } from '@/lib/commercial/demo-inventory.server';
import { loadCommercialNumbers } from '@/lib/commercial/weekly-funnel.server';
import { resetRateLimitProviderForTests } from '@/lib/rsvp/security/rate-limit-provider';
import { getEnv } from '@/lib/server/env';
import { loadDemoReport } from '@/lib/tracking/demo-conversion-report.server';
import { loadMetaDelivery } from '@/lib/tracking/meta-delivery.server';
import * as route from '@/pages/api/agent/commercial';

const KEY = 'k'.repeat(43);
const ENDPOINT = 'https://www.celebra-me.com/api/agent/commercial';
/** Personal data the loaders could carry one day; none of it may leave. */
const LEAK = {
	customerName: 'Ana Pérez',
	phone: '5215500000101',
	email: 'ana@example.com',
	orderId: 'order-secret-1',
};

const mocks = {
	env: getEnv as jest.Mock,
	numbers: loadCommercialNumbers as jest.Mock,
	links: loadDemoLinks as jest.Mock,
	report: loadDemoReport as jest.Mock,
	delivery: loadMetaDelivery as jest.Mock,
};
const loaders = [mocks.numbers, mocks.links, mocks.report, mocks.delivery];

const ads = {
	spend: 700,
	spendDays: 7,
	conversations: null,
	conversationDays: 0,
	conversationsComplete: false,
	costPerConversation: null,
};
const source = { source: 'meta_whatsapp', count: 1, revenue: 1000 };
const orders = {
	confirmed: 2,
	fromMeta: 1,
	unknownSource: 1,
	sources: [source],
	revenue: 2000,
	collected: 1500,
};
const leads = { qualified: 3, lost: 1, lostByReason: [{ reason: 'price', count: 1 }] };
const range = { startDate: '2026-12-21', endDate: '2026-12-27', costPerOrder: 350 };
const month = {
	count: 2,
	revenue: 2000,
	collected: 1500,
	discounts: 0,
	averageTicket: null,
};
const campaign = { id: '52657409047139', name: 'v9' };
const site = { sessions: 90, demoSessions: 40, whatsappSessions: 5 };
const demo = { slug: 'brisa', title: 'Brisa', href: '/brisa' };
const delivery = {
	mode: 'production',
	status: 'correct',
	waiting: 0,
	failed: 0,
	unconfirmed: 0,
	olderFailures: 1,
	expiredClaims: 0,
	scheduledRetries: 0,
};

const loadedRange = {
	...range,
	...LEAK,
	ads: { ...ads, ...LEAK },
	leads: { ...leads, ...LEAK, lostByReason: [{ ...leads.lostByReason[0], ...LEAK }] },
	orders: {
		...orders,
		...LEAK,
		unknownSourceOrderId: LEAK.orderId,
		sources: [{ ...source, ...LEAK }],
	},
};
const allowedRange = { ...range, ads, leads, orders };

const call = (headers: Record<string, string> = {}, url = ENDPOINT) =>
	route.GET({
		request: new Request(url, { headers }),
	} as unknown as APIContext) as Promise<Response>;
const withKey = (key = KEY) => call({ authorization: `Bearer ${key}` });

let logs: jest.SpyInstance[];
const logged = () => JSON.stringify(logs.flatMap((log) => log.mock.calls));

beforeEach(() => {
	jest.resetAllMocks();
	resetRateLimitProviderForTests();
	logs = (['info', 'warn', 'error', 'log'] as const).map((level) =>
		jest.spyOn(console, level).mockImplementation(() => undefined),
	);
	mocks.env.mockImplementation((name: string) => (name === 'AGENT_READ_TOKEN' ? KEY : ''));
	mocks.numbers.mockResolvedValue({
		...LEAK,
		funnel: {
			weeks: [loadedRange],
			last4: loadedRange,
			previous4: { ...loadedRange, ads: null, leads: null, orders: null, costPerOrder: null },
			campaigns: [{ ...campaign, ...ads, ...LEAK }],
			lastSpendDate: '2026-12-31',
		},
		month: { ...month, ...LEAK, sources: [{ ...source, ...LEAK }] },
		failedDeliveries: 0,
	});
	mocks.links.mockResolvedValue([
		{ ...demo, ...LEAK, invitationTitle: 'x', eventType: 'xv', inShowroom: true },
		{ slug: 'new', title: 'New', href: '/new' },
	]);
	mocks.report.mockResolvedValue({
		site: { ...site, ...LEAK },
		demos: {
			brisa: { views: 10, opened: { sessions: 4, of: 8, ...LEAK }, contacted: 0, ...LEAK },
		},
	});
	mocks.delivery.mockResolvedValue({
		...delivery,
		...LEAK,
		depositsWithoutEvent: [{ id: LEAK.orderId, label: LEAK.customerName }],
		settlementsWithoutEvent: [],
	});
});

afterEach(() => jest.restoreAllMocks());

describe('GET /api/agent/commercial access', () => {
	it.each([
		['missing', ''],
		['shorter than 32 characters', 'k'.repeat(31)],
	])('answers 404 when the configured key is %s', async (_, configured) => {
		mocks.env.mockReturnValue(configured);
		expect((await withKey(configured || KEY)).status).toBe(404);
		loaders.forEach((loader) => expect(loader).not.toHaveBeenCalled());
	});

	it.each<[string, () => Promise<Response>]>([
		['no key', () => call()],
		['a wrong key', () => withKey('x'.repeat(43))],
		['another scheme', () => call({ authorization: `Basic ${KEY}` })],
		['a bare key', () => call({ authorization: KEY })],
		[
			'the key in the URL',
			() => call({}, `${ENDPOINT}?token=${KEY}&authorization=Bearer ${KEY}`),
		],
		['the key in another header', () => call({ 'x-api-key': KEY, cookie: `token=${KEY}` })],
	])('answers 401 with %s, before any read', async (_, send) => {
		const response = await send();
		expect(response.status).toBe(401);
		expect(response.headers.get('Cache-Control')).toBe('no-store, private');
		loaders.forEach((loader) => expect(loader).not.toHaveBeenCalled());
	});

	it('answers 429 from the eleventh request in a minute, before any read', async () => {
		for (let hit = 0; hit < 10; hit += 1) expect((await call()).status).toBe(401);
		expect((await withKey()).status).toBe(429);
		loaders.forEach((loader) => expect(loader).not.toHaveBeenCalled());
	});

	it('exports no handler for any other method', () => {
		expect(Object.keys(route).sort()).toEqual(['GET', 'prerender']);
		expect(route.prerender).toBe(false);
	});

	it('logs the outcome without the key or the IP', async () => {
		const headers = { 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '203.0.113.7' };
		await call({ ...headers, authorization: `Bearer ${KEY}` });
		await call({ ...headers, authorization: 'Bearer wrong-key' });
		expect(logged()).toContain('access granted');
		expect(logged()).toContain('access rejected');
		for (const secret of [KEY, 'wrong-key', '203.0.113.7']) {
			expect(logged()).not.toContain(secret);
		}
	});
});

describe('GET /api/agent/commercial response', () => {
	it('returns exactly the allowed fields, whatever else the loaders bring', async () => {
		const response = await withKey();
		expect(response.status).toBe(200);
		expect(response.headers.get('Cache-Control')).toBe('no-store, private');
		const text = await response.text();
		Object.values(LEAK).forEach((value) => expect(text).not.toContain(value));
		expect(JSON.parse(text)).toStrictEqual({
			generatedAt: expect.any(String),
			numbers: {
				weeks: [allowedRange],
				last4: allowedRange,
				previous4: { ...range, ads: null, leads: null, orders: null, costPerOrder: null },
				campaigns: [{ ...campaign, ...ads }],
				lastSpendDate: '2026-12-31',
				month: { ...month, sources: [source] },
				failedDeliveries: 0,
				attention: [{ id: 'sources', title: '1 pedido sin origen' }],
			},
			demos: {
				startDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
				endDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
				site,
				items: [
					{ ...demo, views: 10, opened: { sessions: 4, of: 8 }, contacted: 0 },
					{
						slug: 'new',
						title: 'New',
						href: '/new',
						views: null,
						opened: null,
						contacted: null,
					},
				],
			},
			delivery: { ...delivery, depositsWithoutEvent: 1, settlementsWithoutEvent: 0 },
		});
	});

	it.each([
		['numbers', mocks.numbers],
		['demos', mocks.report],
		['demos', mocks.links],
		['delivery', mocks.delivery],
	])('leaves only %s null when its read fails', async (block, loader) => {
		loader.mockRejectedValue(new Error('upstream detail'));
		const response = await withKey();
		const text = await response.text();
		const body = JSON.parse(text);
		expect(response.status).toBe(200);
		expect(text).not.toContain('upstream detail');
		for (const name of ['numbers', 'demos', 'delivery']) {
			expect([name, body[name] === null]).toEqual([name, name === block]);
		}
	});

	it('keeps the sources that could not be read as null', async () => {
		mocks.numbers.mockResolvedValue({
			funnel: {
				weeks: [],
				last4: { ...range, ads: null, leads: null, orders: null, costPerOrder: null },
				previous4: { ...range, ads: null, leads: null, orders: null, costPerOrder: null },
				campaigns: null,
				lastSpendDate: null,
			},
			month: null,
			failedDeliveries: null,
		});
		const { numbers } = await (await withKey()).json();
		expect(numbers).toMatchObject({
			campaigns: null,
			lastSpendDate: null,
			month: null,
			failedDeliveries: null,
		});
	});
});
