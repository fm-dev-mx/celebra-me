import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { serveStaticVideo } from '@/lib/server/static-video';

const URL_BASE = 'https://www.celebra-me.com';
const VIDEO = `${URL_BASE}/videos/demo/opening.mp4`;
const ETAG = '"v1"';

/** Answers like Workers static assets: the whole file, whatever the range. */
function fakeAssets(status = 200) {
	return {
		fetch: jest.fn(
			async (request: Request) =>
				new Response(status === 200 && request.method === 'GET' ? '0123456789' : null, {
					status,
					headers: {
						'content-type': 'video/mp4',
						'content-length': '10',
						'x-frame-options': 'DENY',
						etag: ETAG,
					},
				}),
		),
	};
}

async function get(headers: Record<string, string> = {}, assets = fakeAssets()) {
	const response = await serveStaticVideo(new Request(VIDEO, { headers }), assets);
	if (!response) throw new Error('expected a video response');
	return { response, body: await response.text(), assets };
}

describe('serveStaticVideo', () => {
	it.each([
		['bytes=0-1', '01', 'bytes 0-1/10'],
		['bytes=4-', '456789', 'bytes 4-9/10'],
		['bytes=8-99', '89', 'bytes 8-9/10'],
		['bytes=-3', '789', 'bytes 7-9/10'],
		['bytes=-99', '0123456789', 'bytes 0-9/10'],
	])('cuts %s and keeps the asset headers', async (range, expected, contentRange) => {
		const { response, body, assets } = await get({ range });

		expect(response.status).toBe(206);
		expect(body).toBe(expected);
		expect(response.headers.get('content-range')).toBe(contentRange);
		expect(response.headers.get('content-length')).toBe(String(expected.length));
		expect(response.headers.get('accept-ranges')).toBe('bytes');
		expect(response.headers.get('content-type')).toBe('video/mp4');
		expect(response.headers.get('x-frame-options')).toBe('DENY');
		expect(assets.fetch.mock.calls[0][0].headers.has('range')).toBe(false);
	});

	it.each(['bytes=10-', 'bytes=-0'])('refuses %s past the end of the file', async (range) => {
		const { response, body } = await get({ range });

		expect(response.status).toBe(416);
		expect(response.headers.get('content-range')).toBe('bytes */10');
		expect(body).toBe('');
	});

	it.each([
		['no range', {}],
		['several ranges', { range: 'bytes=0-1,4-5' }],
		['a reversed range', { range: 'bytes=5-2' }],
		['an empty range', { range: 'bytes=-' }],
		['another unit', { range: 'items=0-1' }],
		['a range of an older file', { range: 'bytes=0-1', 'if-range': '"v0"' }],
	])('sends the whole file for %s', async (_case, headers) => {
		const { response, body } = await get(headers as Record<string, string>);

		expect(response.status).toBe(200);
		expect(body).toBe('0123456789');
		expect(response.headers.get('accept-ranges')).toBe('bytes');
		expect(response.headers.has('content-range')).toBe(false);
	});

	it('keeps the range when the browser holds the same file', async () => {
		const { response } = await get({ range: 'bytes=0-1', 'if-range': ETAG });
		expect(response.status).toBe(206);
	});

	it('passes a not-modified answer through', async () => {
		const { response } = await get({ range: 'bytes=0-1' }, fakeAssets(304));
		expect(response.status).toBe(304);
	});

	it('leaves other paths, methods and missing videos to the application', async () => {
		const assets = fakeAssets();
		await expect(serveStaticVideo(new Request(`${URL_BASE}/boda`), assets)).resolves.toBeNull();
		await expect(
			serveStaticVideo(new Request(VIDEO, { method: 'POST' }), assets),
		).resolves.toBeNull();
		expect(assets.fetch).not.toHaveBeenCalled();
		await expect(serveStaticVideo(new Request(VIDEO), fakeAssets(404))).resolves.toBeNull();
		await expect(serveStaticVideo(new Request(VIDEO), undefined)).resolves.toBeNull();
	});

	it('is reached because wrangler sends the video files to the Worker first', () => {
		const config = readFileSync(resolve(process.cwd(), 'wrangler.jsonc'), 'utf8');
		expect(config.match(/"assets":/g)).toHaveLength(1);
		expect(config).toContain(
			'"assets": { "run_worker_first": ["/videos/*.mp4", "/videos/*.webm"] }',
		);
	});
});
