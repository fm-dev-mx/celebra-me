/**
 * @jest-environment jsdom
 */
import {
	mountShowcase,
	resolveSlideOffsets,
	SHOWCASE_REPLAY_MS,
} from '../../src/lib/invitation/demo-entry-showcase';

describe('showcase positions', () => {
	it('centres the slide the track rests on', () => {
		const { centred, offsets } = resolveSlideOffsets(390, 390, 3);
		expect(centred).toBe(1);
		expect(offsets).toEqual([
			{ shift: -1, away: 1 },
			{ shift: 0, away: 0 },
			{ shift: 1, away: 1 },
		]);
	});

	it('changes slide past the middle of a swipe and never leaves the list', () => {
		expect(resolveSlideOffsets(150, 390, 3).centred).toBe(0);
		expect(resolveSlideOffsets(240, 390, 3).centred).toBe(1);
		expect(resolveSlideOffsets(-60, 390, 3).centred).toBe(0);
		expect(resolveSlideOffsets(2000, 390, 3).centred).toBe(2);
	});

	it('shows the first slide while the panel has no width', () => {
		expect(resolveSlideOffsets(0, 0, 3).centred).toBe(0);
	});
});

describe('showcase playback', () => {
	const WIDTH = 390;
	let panel: HTMLElement;
	let calm: boolean;
	const play = jest.fn(() => Promise.resolve());
	const clips = () => [...panel.querySelectorAll('video')];
	const shown = () =>
		[...panel.querySelectorAll<HTMLElement>('[data-showcase-choice]')].findIndex(
			(choice) => !choice.hidden,
		);

	beforeEach(() => {
		jest.useFakeTimers();
		play.mockClear();
		calm = false;
		window.matchMedia = jest.fn().mockImplementation(() => ({ matches: calm }));
		jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
		jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
		const ids = ['carta', 'estuche', 'revista'];
		document.body.innerHTML = `<div id="panel">
			<div data-showcase-track>${ids
				.map(
					(id) =>
						`<section data-showcase-slide><video data-src="/${id}.mp4"></video></section>`,
				)
				.join('')}</div>
			${ids.map(() => '<button data-showcase-to><i></i></button>').join('')}
			${ids.map((id, at) => `<a href="#${id}" data-showcase-choice ${at ? '' : 'aria-current="true"'}>${id}</a>`).join('')}
			<button data-showcase-step="-1"></button><button data-showcase-step="1"></button>
		</div>`;
		panel = document.querySelector('#panel') as HTMLElement;
		const track = panel.querySelector('[data-showcase-track]') as HTMLElement;
		Object.defineProperty(track, 'clientWidth', { value: WIDTH });
		track.scrollTo = ((options: ScrollToOptions) => {
			track.scrollLeft = options.left ?? 0;
			track.dispatchEvent(new Event('scroll'));
		}) as typeof track.scrollTo;
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	it('loads nothing until it opens, and opens on another opening', () => {
		const showcase = mountShowcase(panel);
		expect(clips().some((clip) => clip.src)).toBe(false);
		showcase.open();
		expect(shown()).toBe(1);
		expect(play).toHaveBeenCalledTimes(1);
	});

	it('moves with the arrows, stops at the ends and offers one choice at a time', () => {
		mountShowcase(panel).open();
		const press = (key: string) => {
			panel.dispatchEvent(new KeyboardEvent('keydown', { key }));
			jest.runOnlyPendingTimers();
		};
		press('ArrowRight');
		expect(shown()).toBe(2);
		const [back, next] = panel.querySelectorAll<HTMLButtonElement>('[data-showcase-step]');
		expect([back.disabled, next.disabled]).toEqual([false, true]);
		press('ArrowRight');
		expect(shown()).toBe(2);
		expect(panel.querySelectorAll('[data-showcase-to][aria-current]')).toHaveLength(1);
	});

	it('keeps the keyboard inside when what it was on goes away', () => {
		mountShowcase(panel).open();
		const choices = [...panel.querySelectorAll<HTMLElement>('[data-showcase-choice]')];
		const [back, next] = panel.querySelectorAll<HTMLButtonElement>('[data-showcase-step]');
		const press = (key: string) => {
			document.activeElement?.dispatchEvent(
				new KeyboardEvent('keydown', { key, bubbles: true }),
			);
			jest.runOnlyPendingTimers();
		};
		choices[1].focus();
		press('ArrowLeft');
		expect(document.activeElement).toBe(choices[0]);
		press('ArrowRight');
		expect(document.activeElement).toBe(choices[1]);
		next.focus();
		next.click();
		jest.runOnlyPendingTimers();
		expect(next.disabled).toBe(true);
		expect(document.activeElement).toBe(back);
	});

	it('plays the centred clip again after a rest, until it closes', () => {
		const showcase = mountShowcase(panel);
		showcase.open();
		clips()[1].dispatchEvent(new Event('ended'));
		jest.advanceTimersByTime(SHOWCASE_REPLAY_MS);
		expect(play).toHaveBeenCalledTimes(2);
		clips()[1].dispatchEvent(new Event('ended'));
		showcase.close();
		jest.advanceTimersByTime(SHOWCASE_REPLAY_MS * 2);
		expect(play).toHaveBeenCalledTimes(2);
	});

	it('keeps to the stills for a visitor who asked for less motion', () => {
		calm = true;
		mountShowcase(panel).open();
		expect(shown()).toBe(1);
		expect(play).not.toHaveBeenCalled();
		expect(clips().some((clip) => clip.src)).toBe(false);
	});
});
