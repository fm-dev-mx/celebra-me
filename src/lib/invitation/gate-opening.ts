/** Openings that draw or film their own gate instead of moving the shared envelope. */
import { mountFilmedLetter } from '@/lib/invitation/filmed-letter-reveal';
import { MIRROR_BALL_EXIT_MS, mountMirrorBall } from '@/lib/invitation/mirror-ball-reveal';
import { SILVER_THREAD_EXIT_MS, mountSilverThread } from '@/lib/invitation/silver-thread-reveal';
import { TIED_RIBBONS_EXIT_MS, mountTiedRibbons } from '@/lib/invitation/tied-ribbons-reveal';

/** Keep in step with `chapel-door-clear` in `_chapel-door.scss`. */
export const CHAPEL_DOOR_EXIT_MS = 640;

export interface GateOpening {
	open: (completeReveal: () => void) => void;
	/** How long the gate stays over the cover after it hands over, when it has its own time. */
	exitMs?: number;
}

/** Mounts the opening of a gate variant; `null` leaves the shared envelope choreography in charge. */
export function mountGateOpening(
	host: HTMLElement,
	{ reducedMotion, skipped }: { reducedMotion: boolean; skipped: boolean },
): GateOpening | null {
	switch (host.dataset.variant) {
		// The monogram is drawn on the gate itself (static in captures).
		case 'silver-thread': {
			const thread = mountSilverThread(host, { reducedMotion });
			return thread && { open: thread.open, exitMs: SILVER_THREAD_EXIT_MS };
		}
		// The cut for this screen starts loading while the envelope waits; a gate that will not play
		// never downloads it.
		case 'filmed-letter':
			return mountFilmedLetter(host, {
				reducedMotion: reducedMotion || skipped || Boolean(host.dataset.previewState),
			});
		// Films that are their own clock. The last moments of the door are the cover, held still.
		case 'mirror-ball':
		case 'chapel-door':
			return {
				...mountMirrorBall(host, { still: skipped || Boolean(host.dataset.previewState) }),
				exitMs:
					host.dataset.variant === 'chapel-door'
						? CHAPEL_DOOR_EXIT_MS
						: MIRROR_BALL_EXIT_MS,
			};
		case 'tied-ribbons':
			return {
				...mountTiedRibbons(host, { still: skipped || Boolean(host.dataset.previewState) }),
				exitMs: TIED_RIBBONS_EXIT_MS,
			};
		default:
			return null;
	}
}

/** Plays the ambient clip some envelopes carry behind their own choreography, inside the tap. */
export function playOpeningClip(host: HTMLElement): void {
	const clip = host.querySelector<HTMLVideoElement>('[data-envelope-opening-video]');
	// Reduced motion keeps the poster frame only.
	if (!clip || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	clip.currentTime = 0;
	// The poster frame stays if playback is refused; the CSS opening still runs on top.
	clip.play().catch(() => {});
}
