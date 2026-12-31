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
		expect(resolveSlideOffsets(276, 276, 3)).toEqual({ centred: 1, away: [1, 0, 1] });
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
	const PITCH = 276;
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
		// jsdom has no animations; the progress line needs only one it can cancel.
		Element.prototype.animate = jest.fn().mockReturnValue({ cancel: jest.fn() });
		const ids = ['carta', 'estuche', 'revista'];
		document.body.innerHTML = `<div id="panel">
			<div data-showcase-track>${ids
				.map(
					(id) =>
						`<section data-showcase-slide><video data-src="/${id}.mp4"></video></section>`,
				)
				.join('')}</div>
			${ids.map(() => '<button data-showcase-to><i data-showcase-progress></i></button>').join('')}
			${ids.map((id, at) => `<div data-showcase-choice><a href="#${id}" ${at ? '' : 'aria-current="true"'}>${id}</a></div>`).join('')}
			<button data-showcase-step="-1"></button><button data-showcase-step="1"></button>
		</div>`;
		panel = document.querySelector('#panel') as HTMLElement;
		const track = panel.querySelector('[data-showcase-track]') as HTMLElement;
		// Narrower than the track, so its neighbours peek in at both sides.
		Object.defineProperty(track, 'clientWidth', { value: 390 });
		panel.querySelectorAll('[data-showcase-slide]').forEach((slide, at) => {
			Object.defineProperty(slide, 'offsetLeft', { value: 57 + at * PITCH });
		});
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
		const choices = [...panel.querySelectorAll<HTMLElement>('[data-showcase-choice] a')];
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

	it('goes to the opening whose name or neighbour is tapped, and leaves the last one on its still', () => {
		mountShowcase(panel).open();
		const slides = [...panel.querySelectorAll<HTMLElement>('[data-showcase-slide]')];
		clips()[1].dispatchEvent(new Event('playing'));
		expect(slides[1].dataset.playing).toBe('');
		slides[2].click();
		jest.runOnlyPendingTimers();
		expect(shown()).toBe(2);
		expect(slides[1].dataset.playing).toBeUndefined();
		panel.querySelectorAll<HTMLElement>('[data-showcase-to]')[0].click();
		jest.runOnlyPendingTimers();
		expect(shown()).toBe(0);
	});

	it('keeps to the stills for a visitor who asked for less motion', () => {
		calm = true;
		mountShowcase(panel).open();
		expect(shown()).toBe(1);
		expect(play).not.toHaveBeenCalled();
		expect(clips().some((clip) => clip.src)).toBe(false);
	});

	describe('with the name its visitor typed', () => {
		const at = (clip: HTMLVideoElement, time: number) => {
			Object.defineProperty(clip, 'currentTime', { value: time, writable: true });
			Object.defineProperty(clip, 'paused', { value: false, configurable: true });
		};
		beforeEach(() => {
			document.documentElement.dataset.ownName = '';
			clips()[1].dataset.unnamed = '1.5 3.1';
		});
		afterEach(() => delete document.documentElement.dataset.ownName);

		it('plays only the seconds of a clip that show no name', () => {
			const pause = jest.spyOn(HTMLMediaElement.prototype, 'pause');
			mountShowcase(panel).open();
			const [, clip] = clips();
			const slide = clip.closest<HTMLElement>('[data-showcase-slide]')!;
			expect(play).toHaveBeenCalledTimes(1);
			expect(clip.currentTime).toBe(1.5);

			// A clip that restarts from its first second shows nothing until it is past the name.
			at(clip, 0);
			clip.dispatchEvent(new Event('playing'));
			expect(clip.currentTime).toBe(1.5);
			expect(slide.dataset.playing).toBeUndefined();
			jest.advanceTimersByTime(20);
			expect(slide.dataset.playing).toBe('');

			pause.mockClear();
			clip.currentTime = 3.1;
			jest.advanceTimersByTime(20);
			expect(pause).toHaveBeenCalled();
			Object.defineProperty(clip, 'paused', { value: true, configurable: true });
			jest.advanceTimersByTime(SHOWCASE_REPLAY_MS);
			expect(play).toHaveBeenCalledTimes(2);
			expect(clip.currentTime).toBe(1.5);
		});

		it('shows a clip whose seek landed a hair before the second asked for', () => {
			mountShowcase(panel).open();
			const [, clip] = clips();
			at(clip, 1.499);
			clip.dispatchEvent(new Event('playing'));
			expect(clip.currentTime).toBe(1.499);
			expect(clip.closest<HTMLElement>('[data-showcase-slide]')!.dataset.playing).toBe('');
		});

		it('rests on the still of a clip that always shows the name', () => {
			mountShowcase(panel).open();
			panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
			jest.runOnlyPendingTimers();
			expect(shown()).toBe(2);
			expect(clips()[2].src).toBe('');
			expect(play).toHaveBeenCalledTimes(1);
		});
	});
});
