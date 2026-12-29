/**
 * The showcase of «Ver otra entrada»: every opening fills the screen and plays by itself, and a
 * swipe brings the next one. Clips load only once it opens, and never for a visitor who asked for
 * less motion or less data: they see the stills.
 */

/** Rest between the end of a clip and its next run. */
export const SHOWCASE_REPLAY_MS = 900;

export interface SlideOffset {
	/** Distance from the centre in slides: 0 centred, 1 the next one to the right. */
	shift: number;
	/** The same distance without its side, never over one. */
	away: number;
}

/** Where each slide stands around the centre of the track, and which one is nearest to it. */
export function resolveSlideOffsets(
	scrollLeft: number,
	width: number,
	count: number,
): { centred: number; offsets: SlideOffset[] } {
	const position = width > 0 ? scrollLeft / width : 0;
	const offsets = Array.from({ length: count }, (_, index) => {
		const shift = Math.max(-1.5, Math.min(1.5, index - position));
		return { shift, away: Math.min(1, Math.abs(shift)) };
	});
	const centred = Math.max(0, Math.min(count - 1, Math.round(position)));
	return { centred, offsets };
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
	const bars = [...panel.querySelectorAll<HTMLElement>('[data-showcase-to]')];
	const steps = [...panel.querySelectorAll<HTMLButtonElement>('[data-showcase-step]')];
	const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
	const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
	const plays = () => !calm.matches && !connection?.saveData;
	let current = -1;
	let replay = 0;
	let frame = 0;
	let progress: Animation | undefined;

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
		const held = document.activeElement;
		choices.forEach((choice, at) => (choice.hidden = at !== index));
		bars.forEach((bar, at) => {
			if (at === index) bar.setAttribute('aria-current', 'true');
			else bar.removeAttribute('aria-current');
		});
		for (const step of steps) {
			const next = index + Number(step.dataset.showcaseStep);
			step.disabled = next < 0 || next >= slides.length;
		}
		// What had the focus may have just gone; without it the arrow keys would stop answering.
		if (choices.some((choice) => choice === held))
			choices[index].focus({ preventScroll: true });
		else if (steps.some((step) => step === held && step.disabled)) {
			steps.find((step) => !step.disabled)?.focus({ preventScroll: true });
		}
		run(index);
		if (plays()) [index + 1, index - 1].forEach(load);
	};

	const sync = () => {
		frame = 0;
		if (!track) return;
		const { centred, offsets } = resolveSlideOffsets(
			track.scrollLeft,
			track.clientWidth,
			slides.length,
		);
		offsets.forEach(({ shift, away }, index) => {
			slides[index].style.setProperty('--shift', shift.toFixed(3));
			slides[index].style.setProperty('--away', away.toFixed(3));
		});
		show(centred);
	};

	const go = (index: number, smooth = true) => {
		if (!track || index < 0 || index >= slides.length) return;
		track.scrollTo({
			left: index * track.clientWidth,
			behavior: smooth && !calm.matches ? 'smooth' : 'instant',
		});
	};

	clips.forEach((clip, index) => {
		clip?.addEventListener('playing', () => {
			slides[index].dataset.playing = '';
			progress?.cancel();
			progress = bars[index]?.firstElementChild?.animate(
				[{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
				{
					duration: Math.max(1, (clip.duration - clip.currentTime) * 1000),
					fill: 'forwards',
				},
			);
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
	bars.forEach((bar, index) => bar.addEventListener('click', () => go(index)));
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
			const seen = choices.findIndex((choice) => choice.hasAttribute('aria-current'));
			go((seen + 1) % slides.length, false);
			sync();
		},
		close() {
			stop();
			current = -1;
		},
	};
}
