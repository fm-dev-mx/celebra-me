import {
	createMemoriesThumbnail,
	measureVideoDurationSeconds,
	optimizeMemoriesImage,
	validateMemoriesFile,
	validateMemoriesVideoDuration,
} from '@/lib/memories/client/media-prep';
import {
	MEMORIES_THUMBNAIL_MAX_BYTES,
	MEMORIES_THUMBNAIL_MAX_DIMENSION_PX,
	MEMORIES_THUMBNAIL_MIME_TYPE,
} from '@/lib/memories/contract/object-key';
import { MEMORIES_VIDEO_METADATA_TIMEOUT_MS } from '@/lib/memories/contract/limits';
import {
	MEMORIES_MAX_IMAGE_BYTES,
	MEMORIES_MAX_VIDEO_BYTES,
	MEMORIES_IMAGE_OPTIMIZATION_MAX_DIMENSION_PX,
	MEMORIES_IMAGE_OPTIMIZATION_QUALITY,
	MEMORIES_MAX_VIDEO_DURATION_SECONDS,
} from '@/lib/memories/contract/media-policy';

/** A file that reports `size` without allocating it. */
function fileOfSize(name: string, type: string, size: number): File {
	const file = new File([new Uint8Array(1)], name, { type });
	Object.defineProperty(file, 'size', { value: size });
	return file;
}

describe('validateMemoriesFile', () => {
	it.each([
		['a photo exactly at the limit', 'foto.jpg', 'image/jpeg', MEMORIES_MAX_IMAGE_BYTES, null],
		[
			'a photo one byte above the limit',
			'foto.jpg',
			'image/jpeg',
			MEMORIES_MAX_IMAGE_BYTES + 1,
			'file_too_large',
		],
		['an iPhone HEIC photo declared without a type', 'IMG_0001.HEIC', '', 3_000_000, null],
		['a video exactly at the limit', 'baile.mp4', 'video/mp4', MEMORIES_MAX_VIDEO_BYTES, null],
		[
			'a video one byte above the limit',
			'baile.mp4',
			'video/mp4',
			MEMORIES_MAX_VIDEO_BYTES + 1,
			'video_too_large',
		],
		[
			'an iPhone .mov declared without a type',
			'IMG_0002.MOV',
			'',
			MEMORIES_MAX_VIDEO_BYTES + 1,
			'video_too_large',
		],
		['an empty file', 'vacio.png', 'image/png', 0, 'file_too_large'],
		['an animated GIF', 'baile.gif', 'image/gif', 1_000, 'unsupported_type'],
	] as const)('judges %s', (_label, name, type, size, expected) => {
		expect(validateMemoriesFile(fileOfSize(name, type, size))).toBe(expected);
	});
});

describe('validateMemoriesVideoDuration', () => {
	const video = fileOfSize('baile.mp4', 'video/mp4', 5_000_000);

	it.each([
		['exactly the limit', MEMORIES_MAX_VIDEO_DURATION_SECONDS, null],
		['a hair above the limit', MEMORIES_MAX_VIDEO_DURATION_SECONDS + 0.03, 'video_too_long'],
		['a fractional duration', 12.345678, null],
		['an unknown duration', Number.NaN, 'video_unreadable'],
		['a streaming container without a duration', Number.POSITIVE_INFINITY, 'video_unreadable'],
		['a zero duration', 0, 'video_unreadable'],
	] as const)('judges %s', async (_label, seconds, expected) => {
		await expect(validateMemoriesVideoDuration(video, async () => seconds)).resolves.toBe(
			expected,
		);
	});

	it('reports a video the browser cannot read instead of failing the upload flow', async () => {
		await expect(
			validateMemoriesVideoDuration(video, async () => {
				throw new Error('video_metadata');
			}),
		).resolves.toBe('video_unreadable');
	});

	it('skips the probe for photos', async () => {
		const probe = jest.fn(async () => 5);
		await expect(
			validateMemoriesVideoDuration(fileOfSize('foto.jpg', 'image/jpeg', 10), probe),
		).resolves.toBeNull();
		expect(probe).not.toHaveBeenCalled();
	});
});

describe('measureVideoDurationSeconds', () => {
	const createObjectURL = jest.fn(() => 'blob:video');
	const revokeObjectURL = jest.fn();
	const originalCreate = URL.createObjectURL;
	const originalRevoke = URL.revokeObjectURL;

	beforeEach(() => {
		jest.useFakeTimers();
		createObjectURL.mockClear();
		revokeObjectURL.mockClear();
		URL.createObjectURL = createObjectURL;
		URL.revokeObjectURL = revokeObjectURL;
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
		URL.createObjectURL = originalCreate;
		URL.revokeObjectURL = originalRevoke;
	});

	function captureVideoElement(): { element: () => HTMLVideoElement } {
		let created: HTMLVideoElement | null = null;
		const createElement = document.createElement.bind(document);
		jest.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
			const element = createElement(tagName);
			if (tagName === 'video') created = element as HTMLVideoElement;
			return element;
		});
		return {
			element: () => {
				if (!created) throw new Error('No video element was created.');
				return created;
			},
		};
	}

	it('resolves with the duration the browser read from the metadata', async () => {
		const probe = captureVideoElement();
		const pending = measureVideoDurationSeconds(fileOfSize('baile.mp4', 'video/mp4', 10));
		const element = probe.element();
		Object.defineProperty(element, 'duration', { value: 42.5 });
		element.onloadedmetadata?.(new Event('loadedmetadata'));

		await expect(pending).resolves.toBe(42.5);
		expect(revokeObjectURL).toHaveBeenCalledWith('blob:video');
		expect(jest.getTimerCount()).toBe(0);
	});

	it('gives up when the browser fires neither metadata nor an error', async () => {
		captureVideoElement();
		const pending = measureVideoDurationSeconds(fileOfSize('baile.mov', 'video/quicktime', 10));
		const outcome = expect(pending).rejects.toThrow('video_metadata_timeout');

		jest.advanceTimersByTime(MEMORIES_VIDEO_METADATA_TIMEOUT_MS);

		await outcome;
		expect(revokeObjectURL).toHaveBeenCalledWith('blob:video');
	});
});

/**
 * Canvas stand-ins: jsdom has no 2D context or encoder. Each encode records the canvas size
 * and asks `encode` for the blob, so a test sets what the browser would produce.
 */
function fakeCanvas(encode: (type: string, quality: number) => Blob | null) {
	const encodes: Array<{ width: number; height: number; type: string; quality: number }> = [];
	const drawImage = jest.fn();
	jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
		() => ({ drawImage }) as unknown as CanvasRenderingContext2D,
	);
	jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
		this: HTMLCanvasElement,
		callback: BlobCallback,
		type = 'image/png',
		quality = 1,
	) {
		encodes.push({ width: this.width, height: this.height, type, quality });
		callback(encode(type, quality));
	});
	return { encodes, drawImage };
}

function fakeBitmap(width: number, height: number) {
	const bitmap = { width, height, close: jest.fn() };
	const create = jest.fn(async () => bitmap as unknown as ImageBitmap);
	Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: create });
	return { bitmap, create };
}

const blobOf = (size: number, type: string) => new Blob([new Uint8Array(size)], { type });

describe('optimizeMemoriesImage', () => {
	afterEach(() => {
		jest.restoreAllMocks();
		delete (globalThis as { createImageBitmap?: unknown }).createImageBitmap;
	});

	it('shrinks a large phone photo to the bound, keeping its name and type', async () => {
		const { bitmap } = fakeBitmap(4032, 3024);
		const { encodes, drawImage } = fakeCanvas((type) => blobOf(900_000, type));
		const photo = fileOfSize('IMG_1234.jpg', 'image/jpeg', 4_800_000);

		const optimized = await optimizeMemoriesImage(photo);

		expect(encodes).toEqual([
			{
				width: MEMORIES_IMAGE_OPTIMIZATION_MAX_DIMENSION_PX,
				height: 1920,
				type: 'image/jpeg',
				quality: MEMORIES_IMAGE_OPTIMIZATION_QUALITY,
			},
		]);
		expect(optimized).not.toBe(photo);
		expect(optimized.size).toBe(900_000);
		expect(optimized.name).toBe('IMG_1234.jpg');
		expect(optimized.type).toBe('image/jpeg');
		expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 2560, 1920);
		expect(bitmap.close).toHaveBeenCalled();
	});

	it('never enlarges a small photo', async () => {
		fakeBitmap(800, 600);
		const { encodes } = fakeCanvas((type) => blobOf(50_000, type));

		await optimizeMemoriesImage(fileOfSize('chica.png', 'image/png', 400_000));

		expect(encodes[0]).toMatchObject({ width: 800, height: 600, type: 'image/png' });
	});

	it('keeps the original when re-encoding would not make it smaller', async () => {
		fakeBitmap(1200, 900);
		fakeCanvas((type) => blobOf(300_000, type));
		const photo = fileOfSize('ya-ligera.jpg', 'image/jpeg', 300_000);

		await expect(optimizeMemoriesImage(photo)).resolves.toBe(photo);
	});

	it.each([
		['an iPhone HEIC photo', 'IMG_0001.HEIC', 'image/heic'],
		['a video', 'baile.mp4', 'video/mp4'],
	])('sends %s as it is', async (_label, name, type) => {
		const { create } = fakeBitmap(4032, 3024);
		const file = fileOfSize(name, type, 3_000_000);

		await expect(optimizeMemoriesImage(file)).resolves.toBe(file);
		expect(create).not.toHaveBeenCalled();
	});

	it('sends the original when the browser cannot read or encode the photo', async () => {
		const photo = fileOfSize('rara.jpg', 'image/jpeg', 2_000_000);
		Object.defineProperty(globalThis, 'createImageBitmap', {
			configurable: true,
			value: jest.fn(async () => {
				throw new DOMException('bad image', 'InvalidStateError');
			}),
		});
		await expect(optimizeMemoriesImage(photo)).resolves.toBe(photo);

		fakeBitmap(3000, 2000);
		fakeCanvas(() => null);
		await expect(optimizeMemoriesImage(photo)).resolves.toBe(photo);
	});

	it('sends the original where the browser has no image decoding API', async () => {
		const photo = fileOfSize('vieja.jpg', 'image/jpeg', 2_000_000);
		await expect(optimizeMemoriesImage(photo)).resolves.toBe(photo);
	});

	it('stops when the guest cancels', async () => {
		fakeBitmap(3000, 2000);
		fakeCanvas((type) => blobOf(10, type));
		const controller = new AbortController();
		controller.abort();

		await expect(
			optimizeMemoriesImage(fileOfSize('a.jpg', 'image/jpeg', 2_000_000), controller.signal),
		).rejects.toMatchObject({ name: 'AbortError' });
	});

	it('stops when the guest cancels while the photo is being read, freeing the bitmap', async () => {
		const controller = new AbortController();
		const bitmap = { width: 3000, height: 2000, close: jest.fn() };
		Object.defineProperty(globalThis, 'createImageBitmap', {
			configurable: true,
			value: jest.fn(async () => {
				controller.abort();
				return bitmap as unknown as ImageBitmap;
			}),
		});
		const { encodes } = fakeCanvas((type) => blobOf(10, type));

		await expect(
			optimizeMemoriesImage(fileOfSize('a.jpg', 'image/jpeg', 2_000_000), controller.signal),
		).rejects.toMatchObject({ name: 'AbortError' });
		expect(encodes).toHaveLength(0);
		expect(bitmap.close).toHaveBeenCalled();
	});
});

describe('createMemoriesThumbnail', () => {
	afterEach(() => {
		jest.restoreAllMocks();
		delete (globalThis as { createImageBitmap?: unknown }).createImageBitmap;
	});

	it('renders a small WebP preview of a photo', async () => {
		fakeBitmap(4032, 3024);
		const { encodes } = fakeCanvas((type) => blobOf(40_000, type));

		const thumbnail = await createMemoriesThumbnail(
			fileOfSize('IMG_1234.jpg', 'image/jpeg', 4_800_000),
		);

		expect(encodes).toHaveLength(1);
		expect(encodes[0]).toMatchObject({
			width: MEMORIES_THUMBNAIL_MAX_DIMENSION_PX,
			height: 360,
			type: MEMORIES_THUMBNAIL_MIME_TYPE,
		});
		expect(thumbnail?.type).toBe(MEMORIES_THUMBNAIL_MIME_TYPE);
		expect(thumbnail?.size).toBeLessThanOrEqual(MEMORIES_THUMBNAIL_MAX_BYTES);
	});

	it('lowers the quality until the preview fits, and gives up past the last step', async () => {
		fakeBitmap(4032, 3024);
		const { encodes } = fakeCanvas((type, quality) =>
			blobOf(quality > 0.6 ? MEMORIES_THUMBNAIL_MAX_BYTES + 1 : 60_000, type),
		);
		await expect(
			createMemoriesThumbnail(fileOfSize('a.jpg', 'image/jpeg', 4_000_000)),
		).resolves.toMatchObject({ size: 60_000 });
		expect(encodes.map((encode) => encode.quality)).toEqual([0.72, 0.55]);

		jest.restoreAllMocks();
		fakeBitmap(4032, 3024);
		const heavy = fakeCanvas((type) => blobOf(MEMORIES_THUMBNAIL_MAX_BYTES + 1, type));
		await expect(
			createMemoriesThumbnail(fileOfSize('a.jpg', 'image/jpeg', 4_000_000)),
		).resolves.toBeNull();
		expect(heavy.encodes).toHaveLength(3);
	});

	it('skips the preview on a browser without a WebP encoder', async () => {
		fakeBitmap(1000, 1000);
		fakeCanvas(() => blobOf(10_000, 'image/png'));

		await expect(
			createMemoriesThumbnail(fileOfSize('a.png', 'image/png', 1_000_000)),
		).resolves.toBeNull();
	});

	it('skips the preview of an unsupported file or where decoding is unavailable', async () => {
		await expect(
			createMemoriesThumbnail(fileOfSize('a.jpg', 'image/jpeg', 1_000_000)),
		).resolves.toBeNull();
		fakeBitmap(1000, 1000);
		await expect(
			createMemoriesThumbnail(fileOfSize('a.gif', 'image/gif', 1_000)),
		).resolves.toBeNull();
	});
});
