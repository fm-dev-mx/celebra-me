/**
 * Smooth wheel scrolling for editorial invitations on a fine pointer (`theme.motion: 'editorial'`).
 * Lenis is fetched with a dynamic import only once the envelope has finished, and only on a
 * desktop pointer without reduced motion, so phones never download it. Internal `#…` links
 * glide to the same resting place a native jump gives them.
 */
export function shouldUseSmoothScroll(root: Document = document): boolean {
	if (!root.querySelector('[data-motion="editorial"]')) return false;
	if (typeof window.matchMedia !== 'function') return false;
	return (
		window.matchMedia('(pointer: fine)').matches &&
		!window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}

const pixels = (value: string): number => Number.parseFloat(value) || 0;

/**
 * Distance from the top of the window at which a target rests: the page's `scroll-padding-top`,
 * which already clears the fixed header, plus the target's own `scroll-margin-top`. Lenis subtracts
 * both by itself, so the glide must not pass the header again as an offset.
 */
function restingTop(target: HTMLElement, root: Document): number {
	return (
		pixels(getComputedStyle(root.documentElement).scrollPaddingTop) +
		pixels(getComputedStyle(target).scrollMarginTop)
	);
}

/**
 * A sticky target, or one inside a sticky block, held at its `top` reports where it is pinned, not
 * where it sits in the page, so its position cannot tell whether the glide missed.
 */
function isPinned(target: HTMLElement): boolean {
	for (let el: HTMLElement | null = target; el; el = el.parentElement) {
		const { position, top } = getComputedStyle(el);
		if (position !== 'sticky') continue;
		if (Math.abs(el.getBoundingClientRect().top - Number.parseFloat(top)) < 1) return true;
	}
	return false;
}

type Glider = {
	scrollTo: (target: HTMLElement, options: { onComplete?: () => void }) => void;
};

// Sections below can still grow while the glide runs (images and scenes settle as they are passed),
// so the target is aimed at once more when the glide ends if it came up short or overshot.
const AIM_SLACK_PX = 4;

export function glideTo(
	lenis: Glider,
	target: HTMLElement,
	root: Document = document,
	retries = 2,
): void {
	lenis.scrollTo(target, {
		onComplete: () => {
			if (isPinned(target)) return;
			const miss = target.getBoundingClientRect().top - restingTop(target, root);
			if (retries > 0 && Math.abs(miss) > AIM_SLACK_PX)
				glideTo(lenis, target, root, retries - 1);
		},
	});
}

async function startSmoothScroll(root: Document = document): Promise<void> {
	const { default: Lenis } = await import('lenis');
	const lenis = new Lenis({ lerp: 0.1, syncTouch: false, anchors: false });
	const frame = (time: number) => {
		lenis.raf(time);
		window.requestAnimationFrame(frame);
	};
	window.requestAnimationFrame(frame);

	root.addEventListener('click', (event) => {
		if (event.defaultPrevented || event.button !== 0) return;
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
		const hash = link?.getAttribute('href');
		if (!hash || hash === '#') return;
		const target = root.getElementById(decodeURIComponent(hash.slice(1)));
		if (!target) return;
		event.preventDefault();
		glideTo(lenis, target, root);
		history.pushState(null, '', hash);
	});
}

/** Starts smooth scrolling after the invitation is revealed, when the page qualifies. */
export function initSmoothScroll(root: Document = document): void {
	if (!shouldUseSmoothScroll(root)) return;
	const invitationRoot = root.querySelector<HTMLElement>('[data-reveal-state]');
	const start = () => {
		startSmoothScroll(root).catch(() => {
			// Native scrolling stays in place when the module cannot load.
		});
	};
	if (!invitationRoot || invitationRoot.dataset.revealState === 'revealed') {
		start();
		return;
	}
	const watcher = new MutationObserver(() => {
		if (invitationRoot.dataset.revealState !== 'revealed') return;
		watcher.disconnect();
		start();
	});
	watcher.observe(invitationRoot, { attributes: true, attributeFilter: ['data-reveal-state'] });
}
