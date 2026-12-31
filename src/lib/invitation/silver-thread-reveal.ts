/**
 * Silver-thread opening: one continuous stroke draws a monogram on the closed screen; on open the
 * same stroke unties, traces the cover arch, leaves through its foot and becomes the rule under
 * the names. Geometry is measured from the real cover, so the stroke lands on it at any viewport.
 */

interface ThreadBox {
	left: number;
	top: number;
	width: number;
	height: number;
}

export interface ThreadGeometry {
	viewport: { width: number; height: number };
	/** Cover arch box (round top, square foot), already outset to its ring. */
	arch?: ThreadBox;
	/** Rule under the names, laid out at its final size. */
	rule?: ThreadBox;
	/** Stroke drawn on the closed screen; defaults to «A & I». */
	monogram?: ThreadMonogram;
}

export interface ThreadPath {
	d: string;
	/** Number of path commands that belong to each part, in drawing order. */
	parts: { monogram: string; link: string; arch: string; exit: string };
}

export interface ThreadMonogram {
	/** One stroke in a 300×200 box. Absolute `M`/`C` commands only. */
	d: string;
	/** Where the stroke ends, in the same box; the link to the cover arch starts here. */
	end: { x: number; y: number };
}

/** «A & I» in one stroke, in a 300×200 box. Absolute `M`/`C` commands only. */
export const SILVER_THREAD_MONOGRAM =
	'M 30 138 C 44 156 62 146 72 118 C 84 86 96 56 104 38 C 108 62 116 112 126 150 C 129 162 118 164 106 152 C 88 136 72 122 86 116 C 110 108 160 122 196 116 C 206 114 206 126 194 128 C 176 132 150 160 140 142 C 132 126 150 108 164 92 C 176 78 172 62 162 64 C 152 66 154 80 160 90 C 170 108 186 136 200 152 C 206 159 214 158 222 154 C 232 149 248 149 258 154 C 250 158 242 154 242 140 C 242 110 242 76 242 52 C 242 40 232 38 224 44 C 234 36 252 36 262 44';

/**
 * Monograms keyed by the invitation's seal initials. Unknown initials keep «A & I», the stroke
 * this opening first shipped with, so existing invitations draw exactly what they drew before.
 */
export const SILVER_THREAD_MONOGRAMS: Record<string, ThreadMonogram> = {
	'A·I': { d: SILVER_THREAD_MONOGRAM, end: { x: 262, y: 44 } },
	// «N & E»: a pointed N underlined by a swash, the same looped ampersand, and a script E.
	'N·E': {
		d: 'M 110 46 C 106 80 102 116 98 150 C 84 118 66 82 52 46 C 46 80 40 118 34 150 C 38 172 112 174 124 122 C 140 112 168 122 200 116 C 210 114 210 126 198 128 C 180 132 154 160 144 142 C 136 126 154 108 168 92 C 180 78 176 62 166 64 C 156 66 158 80 164 90 C 174 108 190 136 204 152 C 212 116 226 56 260 50 C 272 48 276 58 270 64 C 260 54 238 60 238 80 C 238 94 250 98 260 98 C 248 98 234 104 234 124 C 234 146 256 154 278 140',
		end: { x: 278, y: 140 },
	},
	// «X & D»: the X runs back over itself to its crossing, the same swash and ampersand, and a D
	// closed from the stem.
	'X·D': {
		d: 'M 32 54 C 42 40 54 74 67 98 C 80 122 92 154 108 140 C 92 154 80 122 67 98 C 78 78 90 52 106 44 C 90 52 78 78 67 98 C 56 118 46 140 30 150 C 38 174 112 174 124 122 C 140 112 168 122 200 116 C 210 114 210 126 198 128 C 180 132 154 160 144 142 C 136 126 154 108 168 92 C 180 78 176 62 166 64 C 156 66 158 80 164 90 C 174 108 190 136 204 152 C 214 130 224 88 232 56 C 228 88 224 118 218 148 C 262 158 290 122 284 84 C 278 48 238 38 212 58',
		end: { x: 212, y: 58 },
	},
};

export const resolveThreadMonogram = (initials?: string): ThreadMonogram =>
	(initials && SILVER_THREAD_MONOGRAMS[initials]) || SILVER_THREAD_MONOGRAMS['A·I'];

const MONOGRAM_BOX = { width: 300, height: 200 };
/** Sprig that closes the rule, in a 34×18 box whose left middle sits on the rule's end. */
const SPRIG = [
	[8, 0, 15, -2, 21, -7],
	[16, -7, 12, -4, 11, -1],
	[16, 1, 23, -1, 28, -6],
	[26, -1, 23, 3, 18, 4],
	[24, 5, 30, 2, 34, -3],
] as const;

const round = (value: number) => Math.round(value * 100) / 100;

/** Where the monogram sits on the closed screen. */
const resolveMonogramBox = (viewport: { width: number; height: number }): ThreadBox => {
	const width = Math.min(viewport.width * 0.7, viewport.height * 0.5, 340);
	const height = (width * MONOGRAM_BOX.height) / MONOGRAM_BOX.width;
	return {
		left: (viewport.width - width) / 2,
		top: viewport.height * 0.4 - height / 2,
		width,
		height,
	};
};

const placeMonogram = (box: ThreadBox, monogram: ThreadMonogram) => {
	const scale = box.width / MONOGRAM_BOX.width;
	let axis = 0;
	const d = monogram.d.replace(/-?\d+(?:\.\d+)?/g, (raw) => {
		const value = Number(raw) * scale + (axis % 2 === 0 ? box.left : box.top);
		axis += 1;
		return String(round(value));
	});
	return {
		d,
		end: { x: box.left + monogram.end.x * scale, y: box.top + monogram.end.y * scale },
	};
};

/**
 * Build the whole stroke. Without a cover arch only the monogram is returned, so the opening
 * degrades to a plain fade on covers that have no arch.
 */
export const buildThreadPath = ({
	viewport,
	arch,
	rule,
	monogram: stroke = resolveThreadMonogram(),
}: ThreadGeometry): ThreadPath => {
	const monogram = placeMonogram(resolveMonogramBox(viewport), stroke);
	const parts = { monogram: monogram.d, link: '', arch: '', exit: '' };
	if (!arch || arch.width <= 0 || arch.height <= 0) {
		return { d: parts.monogram, parts };
	}

	const left = round(arch.left);
	const right = round(arch.left + arch.width);
	const top = round(arch.top);
	const foot = round(arch.top + arch.height);
	const radius = round(Math.min(arch.width / 2, arch.height));
	const shoulder = round(top + radius);

	// From the last serif the stroke swings out to the right and dives to the arch's left foot.
	const { end } = monogram;
	const swing = Math.max(48, viewport.width * 0.14);
	parts.link = ` C ${round(end.x + swing)} ${round(end.y + swing * 0.6)} ${round(left - swing * 0.5)} ${round(foot + swing * 0.7)} ${left} ${foot}`;
	// Up the left side, over the round top, down the right side and back along the foot.
	parts.arch = ` L ${left} ${shoulder} A ${radius} ${radius} 0 0 1 ${right} ${shoulder} L ${right} ${foot} L ${left} ${foot}`;

	if (rule && rule.width > 0) {
		const ruleY = round(rule.top + rule.height / 2);
		const ruleLeft = round(rule.left);
		const ruleRight = round(rule.left + rule.width);
		// The names sit between the arch and the rule, so the stroke goes down the gutter beside them.
		const gutter = round(Math.max(8, Math.min(left, ruleLeft) - 16));
		const bend = Math.min(40, Math.max(12, (ruleY - foot) / 3));
		const sprig = SPRIG.map(
			([x1, y1, x2, y2, x, y]) =>
				` C ${round(ruleRight + x1)} ${round(ruleY + y1)} ${round(ruleRight + x2)} ${round(ruleY + y2)} ${round(ruleRight + x)} ${round(ruleY + y)}`,
		).join('');
		parts.exit =
			` C ${round(left - bend * 0.5)} ${foot} ${gutter} ${round(foot + bend * 0.2)} ${gutter} ${round(foot + bend)}` +
			` L ${gutter} ${round(ruleY - bend * 0.4)}` +
			` Q ${gutter} ${ruleY} ${ruleLeft} ${ruleY} L ${ruleRight} ${ruleY}${sprig}`;
	}

	return { d: parts.monogram + parts.link + parts.arch + parts.exit, parts };
};

/**
 * Underline the stroke leaves under the names, right to left in a 240×12 box. A cover that opts in
 * paints this same curve as its own static rule, in the box `resolveUnderlineBox` returns.
 */
const UNDERLINE_BOX = { width: 240, height: 12 };
const UNDERLINE = { from: [239, 4], curve: [170, 0, 90, 15, 1, 4] } as const;

/** Where the underline sits, from the layout box of the names: 56 % of their width, just below. */
export const resolveUnderlineBox = (names: ThreadBox): ThreadBox => {
	const width = names.width * 0.56;
	return {
		left: names.left,
		top: names.top + names.height * 1.01,
		width,
		height: (width * UNDERLINE_BOX.height) / UNDERLINE_BOX.width,
	};
};

/**
 * Stroke that leaves the monogram, runs down (or up) the right side and ends as the underline of
 * the names. `link` is everything between the monogram and the underline.
 */
export const buildNamesPath = ({
	viewport,
	names,
	monogram: stroke,
}: {
	viewport: { width: number; height: number };
	names: ThreadBox;
	monogram: ThreadMonogram;
}): { d: string; parts: { monogram: string; link: string; underline: string } } => {
	const monogram = placeMonogram(resolveMonogramBox(viewport), stroke);
	const box = resolveUnderlineBox(names);
	const scale = box.width / UNDERLINE_BOX.width;
	const place = (points: readonly number[]) =>
		points
			.map((value, index) => round((index % 2 === 0 ? box.left : box.top) + value * scale))
			.join(' ');
	const point = (x: number, y: number) => `${round(x)} ${round(y)}`;

	const { x, y } = monogram.end;
	const startX = box.left + UNDERLINE.from[0] * scale;
	const startY = box.top + UNDERLINE.from[1] * scale;
	// The stroke turns beside whichever reaches further right, and never leaves the screen.
	const side = Math.min(viewport.width - 20, Math.max(x, names.left + names.width) + 60);
	const rise = y - startY;
	const landing = `${point(startX + (side - startX) * 0.35, startY + scale)} ${point(startX, startY)}`;
	let link: string;
	if (rise > 40) {
		// Names above the monogram: one small loop, then up the side.
		const loop = Math.min(1, rise / 104);
		link =
			` C ${point(x + 24 * loop, y - 15 * loop)} ${point(side + 4 * loop, y - 20 * loop)} ${point(side, y - 48 * loop)}` +
			` C ${point(side - 4 * loop, y - 76 * loop)} ${point(side - 40 * loop, y - 68 * loop)} ${point(side - 32 * loop, y - 44 * loop)}` +
			` C ${point(side - 24 * loop, y - 20 * loop)} ${point(side + 10 * loop, y - 50 * loop)} ${point(side + 8 * loop, startY + rise * 0.24)}` +
			` C ${point(side + 6 * loop, startY + rise * 0.02)} ${landing}`;
	} else {
		// Names beside or below it: one wide turn that comes back under them.
		const middle = y - rise * 0.45;
		link =
			` C ${point(x + (side - x) * 0.6, y - (side - x) * 0.38)} ${point(side, y - (side - x) * 0.3)} ${point(side, middle)}` +
			` C ${point(side, startY)} ${landing}`;
	}

	const parts = { monogram: monogram.d, link, underline: ` C ${place(UNDERLINE.curve)}` };
	return { d: parts.monogram + parts.link + parts.underline, parts };
};

/** Layout box of an element, ignoring transforms (the sealed cover is scaled and its rule collapsed). */
const layoutBox = (element: HTMLElement): ThreadBox => {
	let left = 0;
	let top = 0;
	let node: HTMLElement | null = element;
	while (node) {
		left += node.offsetLeft;
		top += node.offsetTop;
		node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
	}
	const style = getComputedStyle(element);
	// `translate` is part of the cover arch's placement, unlike its entrance `scale`.
	const [tx = '0', ty = '0'] = style.translate === 'none' ? [] : style.translate.split(' ');
	const shift = (raw: string, size: number) =>
		raw.endsWith('%') ? (Number.parseFloat(raw) / 100) * size : Number.parseFloat(raw) || 0;
	return {
		left: left + shift(tx, element.offsetWidth) - window.scrollX,
		top: top + shift(ty, element.offsetHeight) - window.scrollY,
		width: element.offsetWidth,
		height: element.offsetHeight,
	};
};

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
// Sine curves for the opening: no sharp acceleration, so the stroke glides rather than snaps.
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
const easeOutSine = (t: number) => Math.sin((t * Math.PI) / 2);
const progress = (now: number, from: number, to: number) =>
	Math.min(1, Math.max(0, (now - from) / (to - from)));

const INTRO_MS = 2600;
const ARCH_CLOSED_MS = 2100;
const UNTIE_MS = 1250;
const GROUND_FADE_FROM_MS = 1400;
const GROUND_FADE_MS = 1350;
const PHOTO_FROM_MS = 1650;
const PHOTO_MS = 1950;
const EXIT_FROM_MS = 3500;
const EXIT_TO_MS = 5200;
const THREAD_FADE_FROM_MS = 5300;
const THREAD_FADE_MS = 1100;
/** Time from the tap at which the cover's own entrance should start. */
const SILVER_THREAD_HANDOVER_MS = 1500;
/** Time the gate must stay mounted after the hand-over so the stroke can finish. */
export const SILVER_THREAD_EXIT_MS =
	THREAD_FADE_FROM_MS + THREAD_FADE_MS - SILVER_THREAD_HANDOVER_MS + 100;

// Opening that ends as the underline of the names (`--silver-thread-reaches-names: true`). The
// letters are gone before the ground clears, and the cover is complete 2.1 s after the tap.
const NAMES_LETTERS_GONE_MS = 850;
const NAMES_GROUND_FROM_MS = 800;
const NAMES_GROUND_TO_MS = 1600;
const NAMES_HANDOVER_MS = 850;
const NAMES_WIPE_MS = 950;
const NAMES_DRAWN_MS = 1500;
const NAMES_LANDED_MS = 2100;

export interface SilverThread {
	/** Run the opening. `onHandover` fires when the cover's own entrance should begin. */
	open: (onHandover: () => void) => void;
}

/** Mount the monogram on the gate. Returns `null` when the gate has no thread markup. */
export const mountSilverThread = (
	host: HTMLElement,
	{ reducedMotion }: { reducedMotion: boolean },
): SilverThread | null => {
	const path = host.querySelector<SVGPathElement>('[data-silver-thread-path]');
	const ground = host.querySelector<HTMLElement>('[data-silver-thread-ground]');
	if (!path) return null;
	const monogram = resolveThreadMonogram(path.dataset.silverThreadMonogram);

	const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });
	const setWindow = (tail: number, head: number, total: number) => {
		// One dash moved by the offset: a zero-length leading dash would leave a round-cap dot.
		path.style.strokeDasharray = `${round(Math.max(0, head - tail))} ${round(total + 1)}`;
		path.style.strokeDashoffset = `${-round(tail)}`;
	};

	let monogramLength = 0;
	let introStart = 0;
	let introFrame = 0;
	let opened = false;

	const introHead = (now: number) =>
		reducedMotion
			? monogramLength
			: monogramLength * easeInOut(progress(now, introStart, introStart + INTRO_MS));

	const layMonogram = () => {
		const { d } = buildThreadPath({ viewport: viewport(), monogram });
		path.setAttribute('d', d);
		monogramLength = path.getTotalLength();
	};

	const drawIntro = (now: number) => {
		if (opened) return;
		setWindow(0, introHead(now), monogramLength);
		if (now < introStart + INTRO_MS) introFrame = window.requestAnimationFrame(drawIntro);
	};

	layMonogram();
	introStart = performance.now();
	if (reducedMotion) {
		setWindow(0, monogramLength, monogramLength);
	} else {
		setWindow(0, 0, monogramLength);
		introFrame = window.requestAnimationFrame(drawIntro);
	}
	host.dataset.silverThreadReady = 'true';

	const onResize = () => {
		if (opened) return;
		layMonogram();
		setWindow(0, introHead(performance.now()), monogramLength);
	};
	window.addEventListener('resize', onResize);

	const measure = (d: string) => {
		const probe = path.cloneNode() as SVGPathElement;
		probe.setAttribute('d', d);
		return probe.getTotalLength();
	};

	const openToNames = (names: HTMLElement, onHandover: () => void) => {
		const startHead = introHead(performance.now());
		const thread = buildNamesPath({ viewport: viewport(), names: layoutBox(names), monogram });
		path.setAttribute('d', thread.d);
		const total = path.getTotalLength();
		const underlineStart = measure(thread.parts.monogram + thread.parts.link);
		host.dataset.silverThreadReaches = 'names';
		// The cover holds its own underline back until the stroke has landed on it.
		names.dataset.silverThreadUnderline = 'drawing';

		const start = performance.now();
		let handedOver = false;
		const handOver = () => {
			if (handedOver) return;
			handedOver = true;
			onHandover();
			names.animate?.(
				[
					{ clipPath: 'inset(-20% 110% -20% -10%)' },
					{ clipPath: 'inset(-20% -10% -20% -10%)' },
				],
				{ duration: NAMES_WIPE_MS, easing: 'cubic-bezier(0.37, 0, 0.63, 1)' },
			);
		};
		let landed = false;
		const land = () => {
			if (landed) return;
			landed = true;
			delete names.dataset.silverThreadUnderline;
			path.style.opacity = '0';
			if (ground) ground.style.opacity = '0';
		};
		const frame = (now: number) => {
			const elapsed = now - start;
			const head =
				startHead +
				(total - startHead) * easeInOutSine(progress(elapsed, 0, NAMES_DRAWN_MS));
			const tail =
				monogramLength * easeInOutSine(progress(elapsed, 0, NAMES_LETTERS_GONE_MS)) +
				(underlineStart - monogramLength) *
					easeInOutSine(progress(elapsed, NAMES_LETTERS_GONE_MS, NAMES_LANDED_MS));
			setWindow(Math.min(tail, head), head, total);
			// The gate is fixed and the cover is not: a guest who scrolls takes the stroke along.
			path.style.transform = `translateY(${-window.scrollY}px)`;
			if (ground) {
				ground.style.opacity = String(
					1 - easeInOutSine(progress(elapsed, NAMES_GROUND_FROM_MS, NAMES_GROUND_TO_MS)),
				);
			}
			if (elapsed >= NAMES_HANDOVER_MS) handOver();
			if (elapsed >= NAMES_LANDED_MS) land();
			else window.requestAnimationFrame(frame);
		};
		window.requestAnimationFrame(frame);
		// rAF is paused in background tabs; the cover must still be handed over complete.
		window.setTimeout(handOver, NAMES_HANDOVER_MS + 400);
		window.setTimeout(land, NAMES_LANDED_MS + 400);
	};

	const open = (onHandover: () => void) => {
		if (opened) return;
		opened = true;
		window.cancelAnimationFrame(introFrame);
		window.removeEventListener('resize', onResize);

		const photoFrame = document.querySelector<HTMLElement>(
			'.invitation-hero .invitation-hero__background',
		);
		const ruleElement = document.querySelector<HTMLElement>(
			'.invitation-hero .invitation-hero__divider',
		);
		const styles = getComputedStyle(host);
		const names = document.querySelector<HTMLElement>(
			'.invitation-hero .invitation-hero__title-wrapper',
		);
		if (names && styles.getPropertyValue('--silver-thread-reaches-names').trim() === 'true') {
			openToNames(names, onHandover);
			return;
		}
		const outset =
			Number.parseFloat(styles.getPropertyValue('--silver-thread-arch-outset')) || 0;
		const hasArch =
			styles.getPropertyValue('--silver-thread-traces-arch').trim() === 'true' &&
			photoFrame instanceof HTMLElement;

		let arch: ThreadBox | undefined;
		if (hasArch) {
			const box = layoutBox(photoFrame);
			arch = {
				left: box.left - outset,
				top: box.top - outset,
				width: box.width + outset * 2,
				height: box.height + outset * 2,
			};
		}
		const rule =
			arch && ruleElement instanceof HTMLElement && ruleElement.offsetWidth > 0
				? layoutBox(ruleElement)
				: undefined;

		const startHead = introHead(performance.now());
		const thread = buildThreadPath({ viewport: viewport(), arch, rule, monogram });
		path.setAttribute('d', thread.d);
		const total = path.getTotalLength();

		const archStart = arch
			? measure(thread.parts.monogram + thread.parts.link)
			: monogramLength;
		const archEnd = arch
			? measure(thread.parts.monogram + thread.parts.link + thread.parts.arch)
			: monogramLength;

		if (arch && photoFrame && typeof photoFrame.animate === 'function') {
			// The photograph rises inside the closed arch, from indigo dusk to full colour. Negative
			// insets keep the frame's outer ring and shadow unclipped.
			photoFrame.animate(
				[
					{ clipPath: 'inset(100% -4rem -4rem -4rem)' },
					{ clipPath: 'inset(-4rem -4rem -4rem -4rem)' },
				],
				{
					delay: PHOTO_FROM_MS,
					duration: PHOTO_MS,
					easing: 'cubic-bezier(0.37, 0, 0.63, 1)',
					fill: 'backwards',
				},
			);
			const photo = photoFrame.querySelector('img');
			photo?.animate(
				[
					{
						filter: 'grayscale(1) sepia(0.6) hue-rotate(185deg) saturate(1.8) brightness(0.62)',
					},
					{ filter: 'grayscale(0) sepia(0) hue-rotate(0deg) saturate(1) brightness(1)' },
				],
				{
					delay: PHOTO_FROM_MS,
					duration: PHOTO_MS + 500,
					easing: 'cubic-bezier(0.33, 0, 0.2, 1)',
					fill: 'backwards',
				},
			);
		}

		// Without an arch to close, the monogram leaves with the ground instead of resting on the cover.
		const threadFadeFrom = arch ? THREAD_FADE_FROM_MS : GROUND_FADE_FROM_MS;
		const start = performance.now();
		let handedOver = false;
		const frame = (now: number) => {
			const elapsed = now - start;

			// The monogram unties from its first stroke while the head runs on to close the arch.
			const closing = easeInOutSine(progress(elapsed, 0, ARCH_CLOSED_MS));
			// The tail clears the monogram and the link early, so no loose letter hangs beside a
			// half-drawn arch.
			const untying = easeOutSine(progress(elapsed, 0, UNTIE_MS));
			let head = startHead + (archEnd - startHead) * closing;
			const tail = archStart * untying;
			if (total > archEnd) {
				head +=
					(total - archEnd) * easeInOutSine(progress(elapsed, EXIT_FROM_MS, EXIT_TO_MS));
			}
			setWindow(arch ? tail : 0, arch ? head : monogramLength, total);

			if (ground) {
				ground.style.opacity = String(
					1 -
						easeOut(
							progress(
								elapsed,
								GROUND_FADE_FROM_MS,
								GROUND_FADE_FROM_MS + GROUND_FADE_MS,
							),
						),
				);
			}
			path.style.opacity = String(
				1 -
					easeInOutSine(
						progress(elapsed, threadFadeFrom, threadFadeFrom + THREAD_FADE_MS),
					),
			);

			if (!handedOver && elapsed >= SILVER_THREAD_HANDOVER_MS) {
				handedOver = true;
				onHandover();
			}
			if (
				elapsed <
				Math.max(threadFadeFrom + THREAD_FADE_MS, GROUND_FADE_FROM_MS + GROUND_FADE_MS)
			) {
				window.requestAnimationFrame(frame);
			}
		};
		window.requestAnimationFrame(frame);
		// rAF is paused in background tabs; the hand-over must still happen.
		window.setTimeout(() => {
			if (handedOver) return;
			handedOver = true;
			onHandover();
		}, SILVER_THREAD_HANDOVER_MS + 400);
	};

	return { open };
};
