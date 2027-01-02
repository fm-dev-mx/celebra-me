/**
 * @jest-environment jsdom
 */
import { FILM_STALL_SLACK_MS, FILM_START_DEADLINE_MS } from '../../src/lib/invitation/gate-film';
import { CHAPEL_DOOR_EXIT_MS, mountGateOpening } from '../../src/lib/invitation/gate-opening';
import {
	MIRROR_BALL_EXIT_MS,
	MIRROR_BALL_HANDOVER_S,
	mountMirrorBall,
} from '../../src/lib/invitation/mirror-ball-reveal';

const LENGTH_S = 4;

describe('mirror ball', () => {
	let host: HTMLElement;
	let film: HTMLVideoElement;
	let time: number;
	let wide: boolean;
	let calm: boolean;
	const play = jest.fn();
	const sources = () =>
		[...film.querySelectorAll('source')].map((source) => source.getAttribute('src'));

	beforeEach(() => {
		jest.useFakeTimers();
		wide = false;
		calm = false;
		time = 0;
		play.mockReset().mockResolvedValue(undefined);
		window.matchMedia = jest.fn().mockImplementation((query: string) => ({
			matches: query.includes('reduced-motion') ? calm : wide,
			addEventListener: jest.fn(),
			removeEventListener: jest.fn(),
		}));
		document.body.innerHTML = `<div id="host"><video data-gate-film data-webm="/b.webm"
			data-mp4="/b.mp4" data-wide-webm="/w.webm" data-wide-mp4="/w.mp4"></video></div>`;
		host = document.querySelector('#host') as HTMLElement;
		film = document.querySelector('video') as HTMLVideoElement;
		film.load = jest.fn();
		film.play = play;
		Object.defineProperty(film, 'duration', { value: LENGTH_S });
		Object.defineProperty(film, 'currentTime', { get: () => time });
	});

	afterEach(() => jest.useRealTimers());

	it.each([
		[false, ['/b.webm', '/b.mp4']],
		[true, ['/w.webm', '/w.mp4']],
	])('loads the cut of the screen (wide: %s)', (isWide, expected) => {
		wide = isWide;
		mountMirrorBall(host, { still: false });
		expect(sources()).toEqual(expected);
	});

	it.each([
		['mirror-ball', MIRROR_BALL_EXIT_MS],
		['chapel-door', CHAPEL_DOOR_EXIT_MS],
	])('plays the film of %s with its own time to clear', (variant, exitMs) => {
		host.dataset.variant = variant;
		const gate = mountGateOpening(host, { reducedMotion: false, skipped: false });
		expect(gate?.exitMs).toBe(exitMs);
		expect(sources()).toEqual(['/b.webm', '/b.mp4']);
	});

	it('loads no film for less motion', () => {
		calm = true;
		mountMirrorBall(host, { still: false });
		expect(sources()).toEqual([]);
	});

	it('brings the cover through the last light of the film, once', () => {
		const done = jest.fn();
		mountMirrorBall(host, { still: false }).open(done);
		film.dispatchEvent(new Event('playing'));
		expect(host.classList).toContain('is-film-playing');
		time = LENGTH_S - MIRROR_BALL_HANDOVER_S - 0.1;
		jest.advanceTimersByTime(40);
		expect(done).not.toHaveBeenCalled();
		time = LENGTH_S - MIRROR_BALL_HANDOVER_S;
		jest.advanceTimersByTime(40);
		film.dispatchEvent(new Event('ended'));
		expect(done).toHaveBeenCalledTimes(1);
	});

	it('goes to the cover when the film is refused, late or stalled', async () => {
		const refused = jest.fn();
		play.mockRejectedValueOnce(new Error('low power'));
		mountMirrorBall(host, { still: false }).open(refused);
		await Promise.resolve();
		await Promise.resolve();
		expect(refused).toHaveBeenCalledTimes(1);

		const late = jest.fn();
		mountMirrorBall(host, { still: false }).open(late);
		jest.advanceTimersByTime(FILM_START_DEADLINE_MS);
		expect(late).toHaveBeenCalledTimes(1);

		const stalled = jest.fn();
		mountMirrorBall(host, { still: false }).open(stalled);
		film.dispatchEvent(new Event('playing'));
		jest.advanceTimersByTime(LENGTH_S * 1000 + FILM_STALL_SLACK_MS);
		expect(stalled).toHaveBeenCalledTimes(1);
	});
});
