/** Builds the veil over the real cover: its photograph, its crop, its names and the cloth. */
import type { EnvelopeVeil } from '@/lib/schemas/content/envelope.schema';
import { loadCloth } from './cloth';
import type { CoverCopy } from './cover';
import { copyCover } from './cover';
import type { VeilFraming, VeilRenderer } from './renderer';
import { blurredPhoto, embroidery, rippleMask } from './textures';

/** Same breakpoint as the desktop photograph of the hero. */
const WIDE_COVER = '(min-width: 992px)';
const DEFAULT_SUN: [number, number] = [0.5, 0.4];
/** A photograph that ends inside the screen fades over the last part of its box. */
const FADE_START = 0.72;
/** Beyond the photograph: a full-bleed cover never fades. */
const NO_FADE: [number, number] = [2, 3];

async function loadPhotograph(source: string): Promise<HTMLImageElement> {
	const photo = new Image();
	photo.crossOrigin = 'anonymous';
	photo.src = source;
	await photo.decode();
	return photo;
}

/** Position of a `cover` image inside its box, from a computed `object-position` value. */
function coverOffset(value: string | undefined, free: number): number {
	if (!value) return free / 2;
	const amount = Number.parseFloat(value);
	if (Number.isNaN(amount)) return free / 2;
	return value.endsWith('%') ? (free * amount) / 100 : amount;
}

type Colour = [number, number, number];

function readColour(value: string): Colour | undefined {
	const [red, green, blue] = (value.match(/[\d.]+/gu) ?? []).map(
		(channel) => Number(channel) / 255,
	);
	return blue === undefined ? undefined : [red, green, blue];
}

/** Sea grey of the first veil; another cover names its own in `--veil-shade`. */
const DEFAULT_SHADE: Colour = [0.55, 0.655, 0.64];

/** Places the photograph on the overlay; fades only the edges that end inside it. */
export function frame(
	hero: HTMLElement,
	image: HTMLImageElement,
	photo: HTMLImageElement,
	layer: HTMLElement,
	sunInPhoto: [number, number],
): VeilFraming {
	// The overlay's own box: the window also counts the scrollbar gutter, which the cover leaves free.
	const { width, height } = layer.getBoundingClientRect();
	const box = image.getBoundingClientRect();
	const zoom = Math.max(box.width / photo.naturalWidth, box.height / photo.naturalHeight);
	const drawnWidth = photo.naturalWidth * zoom;
	const drawnHeight = photo.naturalHeight * zoom;
	const [x, y] = getComputedStyle(image).objectPosition.split(' ');
	const left = box.left + coverOffset(x, box.width - drawnWidth);
	const top = box.top + coverOffset(y, box.height - drawnHeight);
	const scale: [number, number] = [width / drawnWidth, height / drawnHeight];
	const offset: [number, number] = [-left / drawnWidth, -top / drawnHeight];
	const picture = (
		image.closest('.invitation-hero__background') ?? image
	).getBoundingClientRect();
	const toPhotoX = (screenX: number): number => (screenX - left) / drawnWidth;
	const toPhotoY = (screenY: number): number => (screenY - top) / drawnHeight;
	return {
		width,
		height,
		scale,
		offset,
		fadeX:
			picture.right < width - 1
				? [toPhotoX(picture.left + picture.width * FADE_START), toPhotoX(picture.right)]
				: NO_FADE,
		fadeY:
			picture.bottom < height - 1
				? [toPhotoY(picture.top + picture.height * FADE_START), toPhotoY(picture.bottom)]
				: NO_FADE,
		ground: readColour(getComputedStyle(hero).backgroundColor) ?? [0, 0, 0],
		shade:
			readColour(getComputedStyle(layer).getPropertyValue('--veil-shade')) ?? DEFAULT_SHADE,
		sun: [(sunInPhoto[0] - offset[0]) / scale[0], (sunInPhoto[1] - offset[1]) / scale[1]],
	};
}

/** Lays out one screen size; returns the copy of the cover that the opening will write. */
export async function buildScene(
	renderer: VeilRenderer,
	hero: HTMLElement,
	layer: HTMLElement,
	config: EnvelopeVeil,
): Promise<CoverCopy> {
	const image = hero.querySelector<HTMLImageElement>('.invitation-hero__background img');
	if (!image) throw new Error('Veil opening needs the cover photograph');
	const wide = window.matchMedia(WIDE_COVER).matches;
	if (!image.complete) await image.decode();
	const [photo] = await Promise.all([
		loadPhotograph(image.currentSrc || image.src),
		document.fonts.ready,
	]);

	const framing = frame(
		hero,
		image,
		photo,
		layer,
		(wide ? config.sunWide : config.sun) ?? DEFAULT_SUN,
	);
	renderer.setFraming(framing);
	renderer.setPhotograph(
		photo,
		blurredPhoto(photo),
		rippleMask(photo, wide ? config.rippleWide : config.ripple),
	);

	const cover = copyCover(hero);
	layer.replaceChildren(cover.element);
	renderer.setEmbroidery(embroidery(cover.words(), framing.width, framing.height));
	cover.paint(-1);

	renderer.setCloth(await loadCloth(framing.width / framing.height));
	return cover;
}
