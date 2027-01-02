/**
 * Tied ribbons: two silk ribbons cross and hold a pair of rings on the paper the cover is printed
 * on. The film is the clock: the names are written while the ribbons settle, and its last frame is
 * the cover itself. A refused, missing or stalled film goes to that frame as a still.
 */
import {
	FILM_STALL_SLACK_MS,
	FILM_START_DEADLINE_MS,
	STILL_LIFE_WIDE_QUERY,
	prepareFilm,
} from '@/lib/invitation/gate-film';

/** Film time at which the ribbons leave the lower paper free and the names begin. */
export const TIED_RIBBONS_WRITE_AT_S = 2.25;
/** The cover takes over once the names are written and the open still covers the film. */
export const TIED_RIBBONS_WRITING_MS = 2000;
const STILL_FADE_MS = 600;
export const TIED_RIBBONS_EXIT_MS = 450;

export function mountTiedRibbons(host: HTMLElement, { still }: { still: boolean }) {
	const film = host.querySelector<HTMLVideoElement>('[data-gate-film]');
	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const holdCut = prepareFilm(film, !still && !reducedMotion, STILL_LIFE_WIDE_QUERY);

	const open = (completeReveal: () => void) => {
		holdCut();
		let settled = false;
		let deadline = 0;
		let frame = 0;

		let writtenAt: number | undefined;

		const write = () => {
			writtenAt ??= Date.now();
			host.classList.add('is-names-written');
		};
		const settle = () => {
			if (settled) return;
			settled = true;
			window.clearTimeout(deadline);
			window.cancelAnimationFrame(frame);
			film?.pause();
			write();
			host.classList.add('is-tied');
			const writing = TIED_RIBBONS_WRITING_MS - (Date.now() - (writtenAt ?? Date.now()));
			window.setTimeout(completeReveal, Math.max(STILL_FADE_MS, writing));
		};
		const follow = () => {
			if (!film || settled) return;
			if (film.currentTime >= TIED_RIBBONS_WRITE_AT_S) write();
			if (film.ended) return settle();
			frame = window.requestAnimationFrame(follow);
		};

		if (!film) return settle();
		deadline = window.setTimeout(settle, FILM_START_DEADLINE_MS);
		film.addEventListener(
			'playing',
			() => {
				if (settled) return;
				host.classList.add('is-film-playing');
				window.clearTimeout(deadline);
				const length = Number.isFinite(film.duration) ? film.duration * 1000 : 3500;
				deadline = window.setTimeout(settle, length + FILM_STALL_SLACK_MS);
				frame = window.requestAnimationFrame(follow);
			},
			{ once: true },
		);
		film.addEventListener('ended', settle, { once: true });
		film.addEventListener('error', settle, { once: true });
		// Called inside the tap; a refusal (low power mode, no codec) goes to the open still.
		film.play().catch(settle);
	};

	return { open };
}
