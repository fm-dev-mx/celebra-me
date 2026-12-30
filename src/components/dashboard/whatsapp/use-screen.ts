import { useEffect, useSyncExternalStore } from 'react';

/** Matches the `xl` breakpoint of the styles, where the record has its own column. */
const WIDE = '(min-width: 1200px)';

function onWideChange(notify: () => void) {
	const query = window.matchMedia(WIDE);
	query.addEventListener('change', notify);
	return () => query.removeEventListener('change', notify);
}

export const useIsWide = (): boolean =>
	useSyncExternalStore(
		onWideChange,
		() => window.matchMedia(WIDE).matches,
		() => false,
	);

/** Less than this is the address bar coming and going, not a keyboard. */
const KEYBOARD_MIN_PX = 120;

/** A phone draws its keyboard over the page: the inbox shrinks so the reply stays above it. */
export function useKeyboardRoom() {
	useEffect(() => {
		const view = window.visualViewport;
		if (!view) return;
		const { style } = document.documentElement;
		const fit = () => {
			const hidden = document.documentElement.clientHeight - view.height;
			// Zooming in also makes the visible part smaller, and there nothing should move.
			if (view.scale > 1.01 || hidden < KEYBOARD_MIN_PX) {
				style.removeProperty('--inbox-height');
				return;
			}
			style.setProperty('--inbox-height', `${view.height}px`);
			window.scrollTo(0, 0);
		};
		view.addEventListener('resize', fit);
		return () => {
			view.removeEventListener('resize', fit);
			style.removeProperty('--inbox-height');
		};
	}, []);
}
