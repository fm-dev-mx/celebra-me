/**
 * @jest-environment jsdom
 */
import {
	FILMED_LETTER_WRITE_AT_S,
	mountFilmedLetter,
	resolveLineTravel,
	resolveSheetTravel,
} from '../../src/lib/invitation/filmed-letter-reveal';
import { FILM_START_DEADLINE_MS } from '../../src/lib/invitation/gate-film';
import { adaptEvent } from '../../src/lib/adapters/event';
import { envelopeOpeningVideoSchema } from '../../src/lib/schemas/content/envelope.schema';
import { loadFixture } from '../helpers/json-fixture';

const filmed = { left: 26, top: 190, width: 338, height: 465 };
const paper = { left: 44, top: 509, width: 288, height: 214 };

/** Applies `translate() scale()` about the centre of a box, as the browser does. */
const place = (
	point: { x: number; y: number },
	about: { left: number; top: number; width: number; height: number },
	move: { x: number; y: number; scale: number },
) => {
	const cx = about.left + about.width / 2;
	const cy = about.top + about.height / 2;
	return {
		x: cx + move.x + (point.x - cx) * move.scale,
		y: cy + move.y + (point.y - cy) * move.scale,
	};
};

describe('filmed-letter hand-over to the cover', () => {
	const travel = resolveSheetTravel(filmed, paper);

	it('lays the cover paper exactly over the filmed sheet', () => {
		const topLeft = {
			x: paper.left,
			y: paper.top + (paper.height / 2) * (1 - travel.stretch),
		};
		const start = place(topLeft, paper, travel);
		expect(start.x).toBeCloseTo(filmed.left, 3);
		expect(start.y).toBeCloseTo(filmed.top, 3);
	});

	it('lays the words over their copy, whatever surrounds them in the block', () => {
		const source = { left: 77, top: 446, width: 221, height: 34 };
		// The block opens with a rule, so its words sit below its centre.
		const block = { left: 60, top: 640, width: 256, height: 57 };
		const target = { left: 72, top: 660, width: 230, height: 36 };
		const line = resolveLineTravel({ source, target, block, sheet: paper, travel });
		const insidePaper = place(
			{ x: target.left, y: target.top + target.height / 2 },
			block,
			line,
		);
		const start = place(insidePaper, paper, travel);
		expect(start.x).toBeCloseTo(source.left, 3);
		expect(start.y).toBeCloseTo(source.top + source.height / 2, 3);
	});
});

describe('filmed-letter playback', () => {
	let host: HTMLElement;
	let film: HTMLVideoElement;
	let time: number;
	const play = jest.fn();

	beforeEach(() => {
		jest.useFakeTimers();
		window.matchMedia = jest.fn().mockReturnValue({
			matches: false,
			addEventListener: jest.fn(),
			removeEventListener: jest.fn(),
		});
		document.body.innerHTML = `<div id="host">
			<video data-gate-film data-webm="/a.webm" data-mp4="/a.mp4"
				data-wide-webm="/w.webm" data-wide-mp4="/w.mp4"></video></div>`;
		host = document.querySelector('#host') as HTMLElement;
		film = document.querySelector('video') as HTMLVideoElement;
		time = 0;
		play.mockReset().mockResolvedValue(undefined);
		Object.defineProperty(film, 'currentTime', { get: () => time });
		film.play = play;
		film.load = jest.fn();
		film.pause = jest.fn();
	});
	afterEach(() => jest.useRealTimers());

	const sources = () => [...film.querySelectorAll('source')].map((s) => s.getAttribute('src'));

	it('loads the portrait cut, and nothing when motion is reduced', () => {
		mountFilmedLetter(host, { reducedMotion: true });
		expect(sources()).toEqual([]);
		mountFilmedLetter(host, { reducedMotion: false });
		expect(sources()).toEqual(['/a.webm', '/a.mp4']);
	});

	it('names the AV1 codec, so a phone without a decoder takes the MP4', () => {
		mountFilmedLetter(host, { reducedMotion: false });
		expect([...film.querySelectorAll('source')].map((source) => source.type)).toEqual([
			'video/webm; codecs="av01.0.08M.08"',
			'video/mp4',
		]);
	});

	it('writes the letter when the film has laid it down, then rests and completes once', () => {
		const complete = jest.fn();
		mountFilmedLetter(host, { reducedMotion: false }).open(complete);
		film.dispatchEvent(new Event('playing'));
		jest.advanceTimersByTime(100);
		expect(host.classList).toContain('is-film-playing');
		expect(host.classList).not.toContain('is-letter-written');

		time = FILMED_LETTER_WRITE_AT_S;
		jest.advanceTimersByTime(50);
		expect(host.classList).toContain('is-letter-written');
		expect(complete).not.toHaveBeenCalled();

		film.dispatchEvent(new Event('ended'));
		jest.advanceTimersByTime(20000);
		expect(complete).toHaveBeenCalledTimes(1);
		expect(host.classList).not.toContain('is-film-still');
	});

	it('goes on to the cover with a tap once there are words to read', () => {
		const complete = jest.fn();
		mountFilmedLetter(host, { reducedMotion: false }).open(complete);
		film.dispatchEvent(new Event('playing'));
		host.dispatchEvent(new Event('pointerdown'));
		expect(complete).not.toHaveBeenCalled();
		time = FILMED_LETTER_WRITE_AT_S;
		jest.advanceTimersByTime(50);
		host.dispatchEvent(new Event('pointerdown'));
		expect(complete).toHaveBeenCalledTimes(1);
	});

	it.each([
		['refuses to play', async () => undefined, true],
		['never starts', async () => jest.advanceTimersByTime(FILM_START_DEADLINE_MS), false],
		['fails to load', async () => void film.dispatchEvent(new Event('error')), false],
	])('shows the still letter when the film %s', async (_case, act, refused) => {
		if (refused) play.mockRejectedValue(new Error('NotAllowedError'));
		const complete = jest.fn();
		mountFilmedLetter(host, { reducedMotion: false }).open(complete);
		await act();
		await Promise.resolve();
		await Promise.resolve();
		expect(host.classList).toContain('is-film-still');
		expect(host.classList).toContain('is-letter-written');
		jest.advanceTimersByTime(20000);
		expect(complete).toHaveBeenCalledTimes(1);
	});
});

describe('envelope.openingVideo', () => {
	const cut = { webm: '/a.webm', mp4: '/a.mp4', poster: '/a.webp', lastFrame: '/b.webp' };

	it('takes a wide cut and keeps the plain clip valid', () => {
		expect(envelopeOpeningVideoSchema.safeParse({ ...cut, wide: cut }).success).toBe(true);
		expect(
			envelopeOpeningVideoSchema.safeParse({ webm: '/a.webm', poster: '/a.webp' }).success,
		).toBe(true);
		expect(
			envelopeOpeningVideoSchema.safeParse({ ...cut, wide: { mp4: '/a.mp4' } }).success,
		).toBe(false);
	});

	it('keeps the opening of the theme when the film is not declared', () => {
		const content = loadFixture('src/invitations/demos/demo-xv-enchanted-rose/content.json');
		const open = (openingVideo?: object) =>
			adaptEvent({
				slug: 'demo-xv-enchanted-rose',
				content: { ...content, envelope: { ...content.envelope, openingVideo } },
			}).envelope.data?.revealVariant;
		expect(open(cut)).toBe('filmed-letter');
		expect(open()).toBeUndefined();
	});
});
