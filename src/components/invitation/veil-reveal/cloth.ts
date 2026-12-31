/** Downloads the baked cloth motion nearest to the screen proportion. */
import landUrl from './cloth/land.bin?url';
import tallUrl from './cloth/tall.bin?url';
import wideUrl from './cloth/wide.bin?url';
import { decodeCloth, type Cloth } from './cloth-format';

function clothUrlFor(aspect: number): string {
	if (aspect < 0.86) return tallUrl;
	return aspect >= 1.86 ? landUrl : wideUrl;
}

const downloads = new Map<string, Promise<ArrayBuffer>>();

async function download(url: string): Promise<ArrayBuffer> {
	const response = await fetch(url);
	if (!response.ok || !response.body) throw new Error(`Veil cloth ${response.status}`);
	const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
	return new Response(stream).arrayBuffer();
}

export async function loadCloth(aspect: number): Promise<Cloth> {
	const url = clothUrlFor(aspect);
	let pending = downloads.get(url);
	if (!pending) {
		pending = download(url);
		downloads.set(url, pending);
		pending.catch(() => downloads.delete(url));
	}
	return decodeCloth(await pending, aspect);
}
