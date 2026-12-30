/**
 * The showcase of «Ver otra entrada»: every opening plays by itself on a small phone, and its name,
 * a swipe or a tap on the neighbour that peeks in brings another one. Clips load only once it opens, and never for a visitor who asked for
 * less motion or less data: they see the stills.
 */

/** Rest between the end of a clip and its next run. */
export const SHOWCASE_REPLAY_MS = 900;

/** How far each slide stands from the centre, in slides and never over one, and the nearest to it. */
export function resolveSlideOffsets(
	scrollLeft: number,
	pitch: number,
	count: number,
): { centred: number; away: number[] } {
	const position = pitch > 0 ? scrollLeft / pitch : 0;
	const away = Array.from({ length: count }, (_, index) =>
		Math.min(1, Math.abs(index - position)),
	);
	const centred = Math.max(0, Math.min(count - 1, Math.round(position)));
	return { centred, away };
}

export interface Showcase {
	/** Shows the opening after the one on the page, so the first thing seen is another one. */
	open(): void;
	close(): void;
}

export function mountShowcase(panel: HTMLElement): Showcase {
	const track = panel.querySelector<HTMLElement>('[data-showcase-track]');
	const slides = [...panel.querySelectorAll<HTMLElement>('[data-showcase-slide]')];
	const clips = slides.map((slide) => slide.querySelector('video'));
	const choices = [...panel.querySelectorAll<HTMLElement>('[data-showcase-choice]')];
	const tabs = [...panel.querySelectorAll<HTMLElement>('[data-showcase-to]')];
	const steps = [...panel.querySelectorAll<HTMLButtonElement>('[data-showcase-step]')];
	const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
	const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
	const plays = () => !calm.matches && !connection?.saveData;
	let current = -1;
	let replay = 0;
	let frame = 0;
	let progress: Animation | undefined;

	/** Distance between the centres of two neighbours. */
	const pitch = () =>
		(slides.length > 1 && slides[1].offsetLeft - slides[0].offsetLeft) ||
		(track?.clientWidth ?? 0);

	const load = (index: number) => {
		const clip = clips[index];
		if (!clip || clip.src || !clip.dataset.src) return;
		clip.src = clip.dataset.src;
		clip.preload = 'auto';
	};

	const stop = () => {
		window.clearTimeout(replay);
		progress?.cancel();
		for (const clip of clips) clip?.pause();
	};

	const run = (index: number) => {
		const clip = clips[index];
		if (!clip || !plays()) return;
		load(index);
		clip.currentTime = 0;
		// A phone in low-power mode refuses: its still stays.
		clip.play().catch(() => undefined);
	};

	const show = (index: number) => {
		if (index === current) return;
		current = index;
		stop();
		// An opening left behind goes back to its still: its clip rests on the cover, where all look alike.
		slides.forEach((slide, at) => at !== index && delete slide.dataset.playing);
		const held = choices.findIndex((choice) => choice.contains(document.activeElement));
		const step = steps.find((candidate) => candidate === document.activeElement);
		choices.forEach((choice, at) => (choice.hidden = at !== index));
		tabs.forEach((tab, at) => {
			if (at === index) tab.setAttribute('aria-current', 'true');
			else tab.removeAttribute('aria-current');
		});
		for (const candidate of steps) {
			const next = index + Number(candidate.dataset.showcaseStep);
			candidate.disabled = next < 0 || next >= slides.length;
		}
		// What had the focus may have just gone; without it the arrow keys would stop answering.
		if (held >= 0) choices[index].querySelector('a')?.focus({ preventScroll: true });
		else if (step?.disabled) {
			steps.find((candidate) => !candidate.disabled)?.focus({ preventScroll: true });
		}
		run(index);
		if (plays()) [index + 1, index - 1].forEach(load);
	};

	const sync = () => {
		frame = 0;
		if (!track) return;
		const { centred, away } = resolveSlideOffsets(track.scrollLeft, pitch(), slides.length);
		away.forEach((distance, index) => {
			slides[index].style.setProperty('--away', distance.toFixed(3));
		});
		show(centred);
	};

	const go = (index: number, smooth = true) => {
		if (!track || index < 0 || index >= slides.length) return;
		track.scrollTo({
			left: index * pitch(),
			behavior: smooth && !calm.matches ? 'smooth' : 'instant',
		});
	};

	clips.forEach((clip, index) => {
		clip?.addEventListener('playing', () => {
			slides[index].dataset.playing = '';
			progress?.cancel();
			progress = tabs[index]
				?.querySelector('[data-showcase-progress]')
				?.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
					duration: Math.max(1, (clip.duration - clip.currentTime) * 1000),
					fill: 'forwards',
				});
		});
		clip?.addEventListener('ended', () => {
			if (index === current) replay = window.setTimeout(run, SHOWCASE_REPLAY_MS, index);
		});
	});

	track?.addEventListener('scroll', () => (frame ||= window.requestAnimationFrame(sync)), {
		passive: true,
	});
	// A turned phone keeps the opening it was showing.
	window.addEventListener('resize', () => {
		if (current >= 0) go(current, false);
	});
	tabs.forEach((tab, index) => tab.addEventListener('click', () => go(index)));
	slides.forEach((slide, index) => slide.addEventListener('click', () => go(index)));
	for (const step of steps) {
		step.addEventListener('click', () => go(current + Number(step.dataset.showcaseStep)));
	}
	panel.addEventListener('keydown', (event) => {
		const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (!step) return;
		event.preventDefault();
		go(current + step);
	});

	return {
		open() {
			current = -1;
			const seen = choices.findIndex((choice) => choice.querySelector('[aria-current]'));
			go((seen + 1) % slides.length, false);
			sync();
		},
		close() {
			stop();
			current = -1;
		},
	};
}
