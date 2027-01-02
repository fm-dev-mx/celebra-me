/**
 * @jest-environment jsdom
 */
import {
	FILM_STALL_SLACK_MS,
	FILM_START_DEADLINE_MS,
	STILL_LIFE_WIDE_QUERY,
} from '../../src/lib/invitation/gate-film';
import {
	TIED_RIBBONS_WRITE_AT_S,
	TIED_RIBBONS_WRITING_MS,
	mountTiedRibbons,
} from '../../src/lib/invitation/tied-ribbons-reveal';

const LENGTH_S = 3.5;

describe('tied ribbons', () => {
	let host: HTMLElement;
	let film: HTMLVideoElement;
	let time: number;
	let ended: boolean;
	let wide: boolean;
	let calm: boolean;
	const play = jest.fn();
	const sources = () =>
		[...film.querySelectorAll('source')].map((source) => source.getAttribute('src'));

	beforeEach(() => {
		jest.useFakeTimers();
		wide = false;
		calm = false;
		ended = false;
		time = 0;
		play.mockReset().mockResolvedValue(undefined);
		window.matchMedia = jest.fn().mockImplementation((query: string) => ({
			matches: query.includes('reduced-motion')
				? calm
				: query === STILL_LIFE_WIDE_QUERY && wide,
			addEventListener: jest.fn(),
			removeEventListener: jest.fn(),
		}));
		document.body.innerHTML = `<div id="host"><video data-gate-film data-webm="/r.webm"
			data-mp4="/r.mp4" data-wide-webm="/w.webm" data-wide-mp4="/w.mp4"></video></div>`;
		host = document.querySelector('#host') as HTMLElement;
		film = document.querySelector('video') as HTMLVideoElement;
		film.load = jest.fn();
		film.pause = jest.fn();
		film.play = play;
		Object.defineProperty(film, 'duration', { value: LENGTH_S });
		Object.defineProperty(film, 'currentTime', { get: () => time });
		Object.defineProperty(film, 'ended', { get: () => ended });
	});

	afterEach(() => jest.useRealTimers());

	it.each([
		[false, ['/r.webm', '/r.mp4']],
		[true, ['/w.webm', '/w.mp4']],
	])('loads the cut of the screen (wide: %s)', (isWide, expected) => {
		wide = isWide;
		mountTiedRibbons(host, { still: false });
		expect(sources()).toEqual(expected);
	});

	it('loads no film for less motion or for a still gate', () => {
		calm = true;
		mountTiedRibbons(host, { still: false });
		expect(sources()).toEqual([]);
		calm = false;
		mountTiedRibbons(host, { still: true });
		expect(sources()).toEqual([]);
	});

	it('writes the names while the ribbons settle and opens once, after they are written', () => {
		const done = jest.fn();
		mountTiedRibbons(host, { still: false }).open(done);
		film.dispatchEvent(new Event('playing'));
		expect(host.classList).toContain('is-film-playing');
		time = TIED_RIBBONS_WRITE_AT_S - 0.1;
		jest.advanceTimersByTime(40);
		expect(host.classList).not.toContain('is-names-written');
		time = TIED_RIBBONS_WRITE_AT_S;
		jest.advanceTimersByTime(40);
		expect(host.classList).toContain('is-names-written');
		expect(host.classList).not.toContain('is-tied');

		time = LENGTH_S;
		ended = true;
		film.dispatchEvent(new Event('ended'));
		jest.advanceTimersByTime(40);
		expect(host.classList).toContain('is-tied');
		expect(done).not.toHaveBeenCalled();
		jest.advanceTimersByTime(TIED_RIBBONS_WRITING_MS);
		expect(done).toHaveBeenCalledTimes(1);
	});

	it('goes to the open still when the film is refused, late, broken or stalled', async () => {
		const opensAfter = async (cause: () => void | Promise<void>) => {
			host.className = '';
			const done = jest.fn();
			mountTiedRibbons(host, { still: false }).open(done);
			await cause();
			expect(host.classList).toContain('is-tied');
			jest.advanceTimersByTime(TIED_RIBBONS_WRITING_MS);
			expect(done).toHaveBeenCalledTimes(1);
		};

		play.mockRejectedValueOnce(new Error('low power'));
		await opensAfter(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		await opensAfter(() => void jest.advanceTimersByTime(FILM_START_DEADLINE_MS));
		await opensAfter(() => void film.dispatchEvent(new Event('error')));
		await opensAfter(() => {
			film.dispatchEvent(new Event('playing'));
			jest.advanceTimersByTime(LENGTH_S * 1000 + FILM_STALL_SLACK_MS);
		});
	});

	it('opens without a film in the page', () => {
		film.remove();
		const done = jest.fn();
		mountTiedRibbons(host, { still: false }).open(done);
		jest.advanceTimersByTime(TIED_RIBBONS_WRITING_MS);
		expect(done).toHaveBeenCalledTimes(1);
	});
});
