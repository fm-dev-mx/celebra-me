/**
 * Serves the filmed openings under `/videos/` with byte ranges.
 *
 * Workers static assets answer a `Range` request with `200` and the whole file, and Safari may
 * refuse to play a video from a server that ignores ranges. `run_worker_first` in
 * `wrangler.jsonc` sends these paths through the Worker, which cuts the requested part.
 */

export const STATIC_VIDEO_PREFIX = '/videos/';

interface AssetsBinding {
	fetch(request: Request): Promise<Response>;
}

type ByteRange = { start: number; end: number } | 'ignored' | 'unsatisfiable';

function hasFetch(value: unknown): value is AssetsBinding {
	return typeof (value as Partial<AssetsBinding> | undefined)?.fetch === 'function';
}

/** Reads one `bytes=` range; several ranges or any other syntax are ignored, as RFC 9110 allows. */
function parseByteRange(header: string, size: number): ByteRange {
	const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
	if (!match || (match[1] === '' && match[2] === '')) return 'ignored';
	if (match[1] === '') {
		const length = Math.min(Number(match[2]), size);
		return length === 0 ? 'unsatisfiable' : { start: size - length, end: size - 1 };
	}
	const start = Number(match[1]);
	const end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
	if (match[2] !== '' && Number(match[2]) < start) return 'ignored';
	return start >= size ? 'unsatisfiable' : { start, end };
}

/** `If-Range` keeps the range only when the browser holds this same version of the file. */
function isSameVersion(ifRange: string | null, etag: string | null): boolean {
	return ifRange === null || (ifRange === etag && !ifRange.startsWith('W/'));
}

/** The video, whole or in part; null when the path is not a video this deploy has. */
export async function serveStaticVideo(
	request: Request,
	assets: unknown,
): Promise<Response | null> {
	if (!new URL(request.url).pathname.startsWith(STATIC_VIDEO_PREFIX)) return null;
	if (request.method !== 'GET' && request.method !== 'HEAD') return null;
	if (!hasFetch(assets)) return null;

	const range = request.headers.get('range');
	const assetHeaders = new Headers(request.headers);
	assetHeaders.delete('range');
	assetHeaders.delete('if-range');
	const asset = await assets.fetch(new Request(request, { headers: assetHeaders }));
	if (asset.status === 404) return null;

	const headers = new Headers(asset.headers);
	headers.set('accept-ranges', 'bytes');
	const whole = (body: BodyInit | null) =>
		new Response(body, { status: asset.status, statusText: asset.statusText, headers });
	if (
		range === null ||
		request.method === 'HEAD' ||
		asset.status !== 200 ||
		!isSameVersion(request.headers.get('if-range'), headers.get('etag'))
	) {
		return whole(asset.body);
	}

	const file = await asset.arrayBuffer();
	const part = parseByteRange(range, file.byteLength);
	if (part === 'ignored') return whole(file);
	if (part === 'unsatisfiable') {
		headers.delete('content-length');
		headers.set('content-range', `bytes */${file.byteLength}`);
		return new Response(null, { status: 416, headers });
	}
	headers.set('content-range', `bytes ${part.start}-${part.end}/${file.byteLength}`);
	headers.set('content-length', String(part.end - part.start + 1));
	return new Response(file.slice(part.start, part.end + 1), { status: 206, headers });
}
