/**
 * Mirror ball: a filmed ball starts to turn, fills the room with light and comes up to the guest.
 * The film is the clock: its last moments dissolve into the cover, and a refused, missing or
 * stalled film hands over at once, because the still room has nothing more to show.
 */
import {
	FILM_STALL_SLACK_MS,
	FILM_START_DEADLINE_MS,
	prepareFilm,
} from '@/lib/invitation/gate-film';

/** The ball keeps moving under the light while the cover comes through. */
export const MIRROR_BALL_HANDOVER_S = 0.7;
export const MIRROR_BALL_EXIT_MS = 1100;

export function mountMirrorBall(host: HTMLElement, { still }: { still: boolean }) {
	const film = host.querySelector<HTMLVideoElement>('[data-gate-film]');
	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const holdCut = prepareFilm(film, !still && !reducedMotion);

	const open = (completeReveal: () => void) => {
		holdCut();
		let finished = false;
		let deadline = 0;
		let frame = 0;

		const finish = () => {
			if (finished) return;
			finished = true;
			window.clearTimeout(deadline);
			window.cancelAnimationFrame(frame);
			completeReveal();
		};
		const follow = () => {
			if (!film || finished) return;
			if (film.ended || film.currentTime >= film.duration - MIRROR_BALL_HANDOVER_S) {
				return finish();
			}
			frame = window.requestAnimationFrame(follow);
		};

		if (!film) return finish();
		deadline = window.setTimeout(finish, FILM_START_DEADLINE_MS);
		film.addEventListener(
			'playing',
			() => {
				if (finished) return;
				host.classList.add('is-film-playing');
				window.clearTimeout(deadline);
				const length = Number.isFinite(film.duration) ? film.duration * 1000 : 4000;
				deadline = window.setTimeout(finish, length + FILM_STALL_SLACK_MS);
				frame = window.requestAnimationFrame(follow);
			},
			{ once: true },
		);
		film.addEventListener('ended', finish, { once: true });
		film.addEventListener('error', finish, { once: true });
		// Called inside the tap; a refusal (low power mode, no codec) goes to the cover.
		film.play().catch(finish);
	};

	return { open };
}
