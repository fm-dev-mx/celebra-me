import { resolveMemoriesUploadOrigin } from '@/lib/server/middleware/route-guards';

const NAME = 'MEMORIES_PRIVATE_UPLOAD_ORIGIN';

describe('resolveMemoriesUploadOrigin', () => {
	const saved = process.env[NAME];

	afterEach(() => {
		if (saved === undefined) delete process.env[NAME];
		else process.env[NAME] = saved;
	});

	it.each([
		[
			'https://celebra-memories-sign.example.workers.dev',
			'https://celebra-memories-sign.example.workers.dev',
		],
		[
			'https://celebra-memories-sign.example.workers.dev/',
			'https://celebra-memories-sign.example.workers.dev',
		],
		['http://127.0.0.1:8787', 'http://127.0.0.1:8787'],
	])('returns the origin of %s', (value, origin) => {
		process.env[NAME] = value;
		expect(resolveMemoriesUploadOrigin()).toBe(origin);
	});

	it.each([
		'',
		'not a url',
		'http://celebra-memories-sign.example.workers.dev',
		'https://celebra-memories-sign.example.workers.dev/upload',
		"https://x.example 'unsafe-eval'",
	])('adds nothing for %j', (value) => {
		process.env[NAME] = value;
		expect(resolveMemoriesUploadOrigin()).toBeUndefined();
	});
});
