/** @jest-environment node */
jest.mock('@inquirer/prompts', () => ({}));

import { runAgentReadKey, type KeyDeps } from '../../scripts/ops/agent-read-key.ts';
import {
	fetchNumbers,
	formatNumbers,
	parseNumbersArgs,
	type NumbersEnvironment,
} from '../../scripts/ops/commercial-numbers.ts';

const KEY = 'a'.repeat(43);
const PRODUCTION = { AGENT_READ_TOKEN_PRODUCTION: KEY } as unknown as NodeJS.ProcessEnv;
const ACCESS = { CLOUDFLARE_ACCESS_CLIENT_ID: 'id', CLOUDFLARE_ACCESS_CLIENT_SECRET: 'secret' };
const EMPTY = {
	generatedAt: '2027-01-02T00:00:00.000Z',
	numbers: null,
	demos: null,
	delivery: null,
};

const answering = (response: Response) => jest.fn().mockResolvedValue(response);
const failure = (read: Promise<unknown>) =>
	read.then(
		() => '',
		(error: Error) => `${error.message} ${error.stack} ${String(error.cause)}`,
	);

describe('pnpm ops:numbers', () => {
	it('reads Production by default and rejects any other environment', () => {
		expect(parseNumbersArgs([])).toEqual({ environment: 'production', json: false });
		expect(parseNumbersArgs(['--', '--env', 'preview', '--json'])).toEqual({
			environment: 'preview',
			json: true,
		});
		expect(() => parseNumbersArgs(['--env', 'local'])).toThrow('production o preview');
		expect(() => parseNumbersArgs(['--url', 'https://example.com'])).toThrow();
	});

	it('sends the key only in the header, to the fixed Production address', async () => {
		const fetcher = answering(Response.json(EMPTY));
		await expect(
			fetchNumbers('production', { ...PRODUCTION, ...ACCESS }, fetcher),
		).resolves.toEqual(EMPTY);
		const [url, init] = fetcher.mock.calls[0];
		expect(url).toBe('https://www.celebra-me.com/api/agent/commercial');
		expect(init.redirect).toBe('manual');
		expect(init.headers).toEqual({
			Accept: 'application/json',
			Authorization: `Bearer ${KEY}`,
		});
	});

	it('adds the Cloudflare Access headers only for Preview, and needs them', async () => {
		const env = { AGENT_READ_TOKEN_PREVIEW: KEY } as unknown as NodeJS.ProcessEnv;
		const fetcher = answering(Response.json(EMPTY));
		await expect(fetchNumbers('preview', env, fetcher)).rejects.toThrow('CLOUDFLARE_ACCESS');
		expect(fetcher).not.toHaveBeenCalled();
		await fetchNumbers('preview', { ...env, ...ACCESS }, fetcher);
		const [url, init] = fetcher.mock.calls[0];
		expect(url).toBe(
			'https://celebra-me-preview.celebra-me-com.workers.dev/api/agent/commercial',
		);
		expect(init.headers).toMatchObject({
			'CF-Access-Client-Id': 'id',
			'CF-Access-Client-Secret': 'secret',
		});
	});

	it.each([301, 302, 307, 308])('refuses a %i redirect', async (status) => {
		const fetcher = answering(
			new Response(null, { status, headers: { location: 'https://example.com' } }),
		);
		const message = await failure(fetchNumbers('production', PRODUCTION, fetcher));
		expect(message).toContain('redirección');
		expect(message).not.toContain(KEY);
		expect(fetcher).toHaveBeenCalledTimes(1);
	});

	it.each([401, 404, 429, 500])('explains a %i without the key', async (status) => {
		const fetcher = answering(new Response(KEY, { status }));
		const message = await failure(fetchNumbers('production', PRODUCTION, fetcher));
		expect(message).not.toBe('');
		expect(message).not.toContain(KEY);
	});

	it('refuses a missing or malformed key before any request, without printing it', async () => {
		const fetcher = jest.fn();
		for (const key of [undefined, 'short', `${KEY}\n${KEY}`]) {
			const env = { AGENT_READ_TOKEN_PRODUCTION: key } as unknown as NodeJS.ProcessEnv;
			const message = await failure(fetchNumbers('production', env, fetcher));
			expect(message).toContain('pnpm ops:numbers:key --env production');
			expect(message).not.toContain(KEY);
		}
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('says what could not be read and never turns missing data into zero', () => {
		expect(formatNumbers(EMPTY, 'production').match(/No se pudo leer/g)).toHaveLength(3);
		const range = {
			startDate: '2026-12-21',
			endDate: '2026-12-27',
			ads: {
				spend: 700,
				spendDays: 7,
				conversations: null,
				conversationDays: 0,
				conversationsComplete: false,
				costPerConversation: null,
			},
			leads: null,
			orders: null,
			costPerOrder: null,
		};
		const text = formatNumbers(
			{
				...EMPTY,
				numbers: {
					weeks: [range],
					last4: range,
					previous4: range,
					campaigns: [],
					lastSpendDate: null,
					month: null,
					failedDeliveries: null,
					attention: [{ id: 'spend', title: 'Sin gasto desde el 27 dic' }],
				},
			},
			'production',
		);
		expect(text).toContain('Semana (21 al 27 dic)');
		expect(text).toContain('conversaciones Sin dato');
		expect(text).toContain('Sin gasto desde el 27 dic');
	});
});

describe('pnpm ops:numbers:key', () => {
	const BEFORE = '# keep\nOTHER=1\nAGENT_READ_TOKEN_PRODUCTION=old\nLAST=2\n';
	let file: string;
	let lines: string[];
	let deps: jest.Mocked<KeyDeps>;

	beforeEach(() => {
		file = BEFORE;
		lines = [];
		deps = {
			interactive: jest.fn(() => true),
			confirm: jest.fn<Promise<boolean>, [NumbersEnvironment], unknown>(async () => true),
			generate: jest.fn(() => KEY),
			upload: jest.fn(),
			readFile: jest.fn(() => file),
			writeFile: jest.fn((content: string) => {
				file = content;
			}),
			log: jest.fn((line: string) => {
				lines.push(line);
			}),
		};
	});

	it('uploads only AGENT_READ_TOKEN and replaces only its own line', async () => {
		await runAgentReadKey(['--env', 'production'], deps);
		expect(deps.upload).toHaveBeenCalledWith('production', { AGENT_READ_TOKEN: KEY });
		expect(file).toBe(BEFORE.replace('=old', `=${KEY}`));
		expect(lines.join('\n')).not.toContain(KEY);
	});

	it('keeps the previous local key and hides the error when the upload fails', async () => {
		deps.upload.mockImplementation(() => {
			throw new Error(`wrangler failed with input ${KEY}`);
		});
		const message = await failure(runAgentReadKey(['--env', 'production'], deps));
		expect(message).toContain('sigue igual');
		expect(message).not.toContain(KEY);
		expect(file).toBe(BEFORE);
	});

	it.each<[string, () => void]>([
		['without an interactive terminal', () => deps.interactive.mockReturnValue(false)],
		['without a confirmation', () => deps.confirm.mockResolvedValue(false)],
	])('changes nothing %s', async (_, arrange) => {
		arrange();
		await failure(runAgentReadKey(['--env', 'production'], deps));
		expect(deps.generate).not.toHaveBeenCalled();
		expect(deps.upload).not.toHaveBeenCalled();
		expect(file).toBe(BEFORE);
	});

	it('needs the environment spelled out', async () => {
		await expect(runAgentReadKey([], deps)).rejects.toThrow('production o preview');
		expect(deps.confirm).not.toHaveBeenCalled();
	});
});
