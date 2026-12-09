import {
	QA_PROD_DOOR_TOKEN_KEY,
	QA_PROD_GUEST_INVITE_ID_KEY,
	parseDoorToken,
	parseGuestInviteId,
	parseProdEnvArgs,
	resolveGuestInviteId,
	runProdEnv,
	type ProdEnvDeps,
} from '../../scripts/qa/prueba-celebra-prod-env.ts';

const TOKEN = 'AbCdEf0123456789_-AbCdEf0123456789_-AbCdEfg';
const INVITE_ID = '3f2b8a54-1c0e-4c35-9a3b-5d7f0c1e2a10';

function makeDeps(answers: string[], overrides: Partial<ProdEnvDeps> = {}) {
	const written: Record<string, string> = {};
	const logs: string[] = [];
	const fetched: string[] = [];
	const deps: ProdEnvDeps = {
		env: {},
		readSecret: async () => answers.shift() ?? '',
		fetchRedirect: async (url) => {
			fetched.push(url.href);
			return `/prueba-celebra?invite=${INVITE_ID}`;
		},
		readFile: () => 'KEEP=1\nPLAYWRIGHT_QA_PROD_DOOR_TOKEN=old\n',
		writeFile: (path, content) => {
			written[path] = content;
		},
		log: (line) => logs.push(line),
		...overrides,
	};
	return { deps, written, logs, fetched };
}

describe('prueba-celebra prod-env: door token', () => {
	it('extracts the token from the www or apex door link or takes the bare token', () => {
		expect(parseDoorToken(`https://www.celebra-me.com/puerta/${TOKEN}`)).toBe(TOKEN);
		expect(parseDoorToken(`https://celebra-me.com/puerta/${TOKEN}`)).toBe(TOKEN);
		expect(parseDoorToken(` ${TOKEN} `)).toBe(TOKEN);
	});

	it('rejects a pass QR, a short value or a token of the wrong length', () => {
		expect(() => parseDoorToken(`https://celebra-me.com/puerta/p/${INVITE_ID}`)).toThrow(
			'QA_PROD_ENV_INVALID',
		);
		expect(() => parseDoorToken('short')).toThrow('QA_PROD_ENV_INVALID');
		expect(() => parseDoorToken(`${TOKEN}x`)).toThrow('QA_PROD_ENV_INVALID');
	});

	it('rejects a link pasted twice, another host or plain http', () => {
		const link = `https://www.celebra-me.com/puerta/${TOKEN}`;
		expect(() => parseDoorToken(`${link}${link}`)).toThrow('QA_PROD_ENV_INVALID');
		expect(() => parseDoorToken(`${link} ${link}`)).toThrow('QA_PROD_ENV_INVALID');
		expect(() => parseDoorToken(`https://example.com/puerta/${TOKEN}`)).toThrow(
			'QA_PROD_ENV_INVALID',
		);
		expect(() => parseDoorToken(`http://www.celebra-me.com/puerta/${TOKEN}`)).toThrow(
			'QA_PROD_ENV_INVALID',
		);
	});
});

describe('prueba-celebra prod-env: guest invite id', () => {
	it('reads the id from the bare value, ?invite=, /invitacion/ and the pass QR', () => {
		expect(parseGuestInviteId(INVITE_ID.toUpperCase())).toBe(INVITE_ID);
		expect(
			parseGuestInviteId(`https://celebra-me.com/xv/prueba-celebra?invite=${INVITE_ID}&a=1`),
		).toBe(INVITE_ID);
		expect(parseGuestInviteId(`https://celebra-me.com/invitacion/${INVITE_ID}`)).toBe(
			INVITE_ID,
		);
		expect(parseGuestInviteId(`/puerta/p/${INVITE_ID}`)).toBe(INVITE_ID);
	});

	it('returns null for a short guest link', () => {
		expect(parseGuestInviteId('https://celebra-me.com/prueba-celebra/ABC123')).toBeNull();
	});

	it('resolves a www or apex short link through one GET on the canonical origin', async () => {
		const { deps, fetched } = makeDeps([]);
		await expect(
			resolveGuestInviteId('https://www.celebra-me.com/prueba-celebra/ABC123', deps),
		).resolves.toBe(INVITE_ID);
		await expect(resolveGuestInviteId('https://celebra-me.com/i/XYZ789', deps)).resolves.toBe(
			INVITE_ID,
		);
		expect(fetched).toEqual([
			'https://www.celebra-me.com/prueba-celebra/ABC123',
			'https://www.celebra-me.com/i/XYZ789',
		]);
	});

	it('reads the id from an absolute www redirect target', async () => {
		const { deps } = makeDeps([], {
			fetchRedirect: async () =>
				`https://www.celebra-me.com/prueba-celebra?invite=${INVITE_ID}`,
		});
		await expect(
			resolveGuestInviteId('https://www.celebra-me.com/prueba-celebra/ABC123', deps),
		).resolves.toBe(INVITE_ID);
	});

	it('never requests another origin or a page that is not a guest link', async () => {
		const { deps, fetched } = makeDeps([]);
		await expect(
			resolveGuestInviteId('https://preview.example.com/prueba-celebra/ABC123', deps),
		).rejects.toThrow('QA_PROD_ENV_INVALID');
		await expect(
			resolveGuestInviteId('https://celebra-me.com/prueba-celebra', deps),
		).rejects.toThrow('QA_PROD_ENV_INVALID');
		expect(fetched).toEqual([]);
	});

	it('fails when the short link does not redirect to an invitation', async () => {
		const { deps } = makeDeps([], { fetchRedirect: async () => null });
		await expect(
			resolveGuestInviteId('https://celebra-me.com/prueba-celebra/ABC123', deps),
		).rejects.toThrow('QA_PROD_ENV_UNRESOLVED');
	});
});

describe('prueba-celebra prod-env: arguments', () => {
	it('defaults to .env.e2e.local and accepts repeated --env-file', () => {
		expect(parseProdEnvArgs([])).toEqual(['.env.e2e.local']);
		expect(
			parseProdEnvArgs([
				'--',
				'--env-file',
				'a/.env.e2e.local',
				'--env-file',
				'b/.env.e2e.local',
			]),
		).toEqual(['a/.env.e2e.local', 'b/.env.e2e.local']);
	});

	it('refuses other files and unknown arguments', () => {
		expect(() => parseProdEnvArgs(['--env-file'])).toThrow('QA_PROD_ENV_USAGE');
		expect(() => parseProdEnvArgs(['--env-file', '.env.local'])).toThrow('QA_PROD_ENV_USAGE');
		expect(() => parseProdEnvArgs(['--nope'])).toThrow('QA_PROD_ENV_USAGE');
	});
});

describe('prueba-celebra prod-env: run', () => {
	it('upserts only the two keys and never logs the values', async () => {
		const { deps, written, logs } = makeDeps([
			`https://celebra-me.com/puerta/${TOKEN}`,
			`?invite=${INVITE_ID}`,
		]);
		await runProdEnv(['--env-file', 'one/.env.e2e.local'], deps);
		expect(Object.values(written)).toEqual([
			`KEEP=1\n${QA_PROD_DOOR_TOKEN_KEY}=${TOKEN}\n${QA_PROD_GUEST_INVITE_ID_KEY}=${INVITE_ID}\n`,
		]);
		expect(logs.join('\n')).not.toContain(TOKEN);
		expect(logs.join('\n')).not.toContain(INVITE_ID);
	});

	it('warns when the shell already sets a key, without printing it', async () => {
		const { deps, logs } = makeDeps([TOKEN, INVITE_ID], {
			env: { [QA_PROD_DOOR_TOKEN_KEY]: 'stale' },
		});
		await runProdEnv([], deps);
		expect(logs.some((line) => line.startsWith(`Warning: ${QA_PROD_DOOR_TOKEN_KEY}`))).toBe(
			true,
		);
		expect(logs.join('\n')).not.toContain('stale');
	});

	it('writes nothing when a value is invalid', async () => {
		const { deps, written } = makeDeps(['bad', INVITE_ID]);
		await expect(runProdEnv([], deps)).rejects.toThrow('QA_PROD_ENV_INVALID');
		expect(written).toEqual({});
	});
});
