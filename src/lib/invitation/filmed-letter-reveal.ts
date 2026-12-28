/**
 * Filmed letter: follows a pre-rendered envelope film and sets the live words against it. The film
 * is the clock (the letter is written when the film has laid it down, not after a fixed delay), and
 * every step has a way out: a refused, missing or stalled film goes to its still last frame.
 */
import { resolveLetterHoldMs } from '@/lib/invitation/reveal-timing';

/** Screens from this ratio up play the wide cut; keep in step with `_filmed-letter.scss`. */
export const FILMED_LETTER_WIDE_QUERY = '(min-aspect-ratio: 4/5)';
/** Film time at which the sheet rests in front of the camera and the words begin. */
export const FILMED_LETTER_WRITE_AT_S = 3.25;
/** Longest wait for the first moving frame before the still letter takes over. */
export const FILMED_LETTER_START_DEADLINE_MS = 1800;
/** Slack over the film's own length before a stalled film is given up. */
const STALL_SLACK_MS = 2500;
/** The still letter needs its words written before the reading pause starts. */
const STILL_WRITE_MS = 2200;
const TRAVEL_MS = 1250;
/** The film clears over the cover's own paper before that paper starts to move. */
const TRAVEL_DELAY_MS = 340;
const TRAVEL_EASE = 'cubic-bezier(0.6, 0, 0.2, 1)';
/** The cover's torn edge sits inside its box: this much more paper hides the filmed edge. */
const PAPER_BLEED = 1.02;

interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}

export interface SheetTravel {
	x: number;
	y: number;
	scale: number;
	/** Extra vertical stretch of the paper alone, so it starts as tall as the filmed sheet. */
	stretch: number;
}

const centerOf = (box: Box) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });

/** Where the cover's paper must start to lie exactly over the filmed sheet. */
export function resolveSheetTravel(from: Box, to: Box): SheetTravel {
	const a = centerOf(from);
	const b = centerOf(to);
	const scale = from.width / to.width;
	return { x: a.x - b.x, y: a.y - b.y, scale, stretch: from.height / (to.height * scale) };
}

/** Where a line of the cover's paper must start, inside that moving paper, to lie over its copy. */
export function resolveLineTravel(input: {
	source: Box;
	target: Box;
	/** The element that moves: it scales from its own centre, which is not always its words'. */
	block: Box;
	sheet: Box;
	travel: SheetTravel;
}): { x: number; y: number; scale: number } {
	const { travel } = input;
	const sheet = centerOf(input.sheet);
	const source = centerOf(input.source);
	const target = centerOf(input.target);
	const block = centerOf(input.block);
	const scale = input.source.width / input.target.width / travel.scale;
	return {
		x:
			(source.x - sheet.x - travel.x) / travel.scale -
			(block.x - sheet.x) -
			(target.x - block.x) * scale,
		y:
			(source.y - sheet.y - travel.y) / travel.scale -
			(block.y - sheet.y) -
			(target.y - block.y) * scale,
		scale,
	};
}

/** The words themselves, without the paddings, rules and blocks each place sets around them. */
function wordsBoxOf(element: Element): Box {
	const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	const words = document.createRange();
	const rects: DOMRect[] = [];
	while (texts.nextNode()) {
		if (!texts.currentNode.textContent?.trim()) continue;
		words.selectNodeContents(texts.currentNode);
		rects.push(...words.getClientRects());
	}
	if (!rects.length) return element.getBoundingClientRect();
	const left = Math.min(...rects.map((rect) => rect.left));
	const top = Math.min(...rects.map((rect) => rect.top));
	return {
		left,
		top,
		width: Math.max(...rects.map((rect) => rect.right)) - left,
		height: Math.max(...rects.map((rect) => rect.bottom)) - top,
	};
}

/** The letter becomes the title card of a framed cover: same paper, same lines, new place. */
function travelToCover(host: HTMLElement): void {
	const sheet = host.querySelector<HTMLElement>('[data-filmed-letter-sheet]');
	const hero = document.querySelector<HTMLElement>('.framed-portrait-hero');
	const paper = hero?.querySelector<HTMLElement>('.framed-portrait-hero__letter');
	if (!sheet || !hero || !paper || typeof paper.animate !== 'function') return;

	const from = sheet.getBoundingClientRect();
	const to = paper.getBoundingClientRect();
	if (!from.width || !to.width) return;

	const timing = {
		duration: TRAVEL_MS,
		delay: TRAVEL_DELAY_MS,
		easing: TRAVEL_EASE,
		fill: 'backwards',
	} as const;
	const travel = resolveSheetTravel(from, to);
	const lines = (['occasion', 'name', 'details'] as const).flatMap((part) => {
		const source = sheet.querySelector(`[data-filmed-letter-part='${part}']`);
		const target = paper.querySelector<HTMLElement>(`.framed-portrait-hero__${part}`);
		if (!source || !target) return [];
		const line = resolveLineTravel({
			source: wordsBoxOf(source),
			target: wordsBoxOf(target),
			block: target.getBoundingClientRect(),
			sheet: to,
			travel,
		});
		return [{ target, line }];
	});

	paper.animate(
		[
			{ transform: `translate(${travel.x}px, ${travel.y}px) scale(${travel.scale})` },
			{ transform: 'none' },
		],
		timing,
	);
	const start = `scale(${PAPER_BLEED}, ${travel.stretch * PAPER_BLEED})`;
	paper.animate([{ transform: start }, { transform: 'none' }], {
		...timing,
		pseudoElement: '::before',
	});
	lines.forEach(({ target, line }) =>
		target.animate(
			[
				{ transform: `translate(${line.x}px, ${line.y}px) scale(${line.scale})` },
				{ transform: 'none' },
			],
			timing,
		),
	);
	// The portrait starts behind the letter and the two part. It moves by its insets and never fades
	// or transforms: a cover may hang its whole ground from the frame, under the frame's own metal,
	// and a stacking context on the frame would lift that ground over it.
	const portrait = hero.querySelector<HTMLElement>('.framed-portrait-hero__photograph');
	if (!portrait) return;
	const behind = centerOf(from);
	const home = centerOf(portrait.getBoundingClientRect());
	portrait.animate(
		[
			{ left: `${behind.x - home.x}px`, top: `${behind.y - home.y}px` },
			{ left: '0px', top: '0px' },
		],
		timing,
	);
}

/**
 * The WebM cuts are AV1 (Main, level 4.0, 8 bit). Naming the codec lets a phone without an AV1
 * decoder go straight to the MP4 instead of starting a film it cannot play.
 */
const FILMED_LETTER_WEBM_TYPE = 'video/webm; codecs="av01.0.08M.08"';

export function mountFilmedLetter(
	host: HTMLElement,
	{ reducedMotion }: { reducedMotion: boolean },
) {
	const film = host.querySelector<HTMLVideoElement>('[data-filmed-letter-film]');
	const wide = window.matchMedia(FILMED_LETTER_WIDE_QUERY);
	let opened = false;

	const loadCut = () => {
		if (!film || opened) return;
		const { webm, mp4, wideWebm, wideMp4 } = film.dataset;
		const isWide = wide.matches && Boolean(wideWebm);
		const sources = [
			{ src: isWide ? wideWebm : webm, type: FILMED_LETTER_WEBM_TYPE },
			{ src: isWide ? wideMp4 : mp4, type: 'video/mp4' },
		];
		film.replaceChildren(
			...sources.flatMap(({ src, type }) => {
				if (!src) return [];
				const source = document.createElement('source');
				source.src = src;
				source.type = type;
				return [source];
			}),
		);
		film.preload = 'auto';
		film.load();
	};
	// Still openings never download the film.
	if (!reducedMotion) {
		loadCut();
		wide.addEventListener('change', loadCut);
	}

	const open = (completeReveal: () => void) => {
		opened = true;
		wide.removeEventListener('change', loadCut);
		host.querySelector('[data-filmed-letter-sheet]')?.removeAttribute('aria-hidden');

		let finished = false;
		let resting = false;
		let deadline = 0;
		let frame = 0;

		const finish = () => {
			if (finished) return;
			finished = true;
			window.clearTimeout(deadline);
			window.cancelAnimationFrame(frame);
			host.removeEventListener('pointerdown', finish);
			document.removeEventListener('keydown', finish);
			travelToCover(host);
			completeReveal();
		};
		const write = () => {
			if (host.classList.contains('is-letter-written')) return;
			host.classList.add('is-letter-written');
			// Once there are words to read, a tap or a key goes on to the cover.
			host.addEventListener('pointerdown', finish);
			document.addEventListener('keydown', finish);
		};
		const rest = (afterMs = 0) => {
			if (resting || finished) return;
			resting = true;
			window.clearTimeout(deadline);
			window.cancelAnimationFrame(frame);
			write();
			deadline = window.setTimeout(finish, afterMs + resolveLetterHoldMs(host));
		};
		const showStill = () => {
			if (resting || finished) return;
			film?.pause();
			host.classList.add('is-film-still');
			rest(STILL_WRITE_MS);
		};
		const follow = () => {
			if (!film || resting || finished) return;
			if (film.currentTime >= FILMED_LETTER_WRITE_AT_S) write();
			if (film.ended) return rest();
			frame = window.requestAnimationFrame(follow);
		};

		if (!film) return showStill();
		deadline = window.setTimeout(showStill, FILMED_LETTER_START_DEADLINE_MS);
		film.addEventListener(
			'playing',
			() => {
				if (resting || finished) return;
				host.classList.add('is-film-playing');
				window.clearTimeout(deadline);
				const length = Number.isFinite(film.duration) ? film.duration * 1000 : 5000;
				deadline = window.setTimeout(showStill, length + STALL_SLACK_MS);
				frame = window.requestAnimationFrame(follow);
			},
			{ once: true },
		);
		film.addEventListener('ended', () => rest(), { once: true });
		film.addEventListener('error', showStill, { once: true });
		// Called inside the tap; a refusal (low power mode, no codec) goes to the still letter.
		film.play().catch(showStill);
	};

	return { open };
}
