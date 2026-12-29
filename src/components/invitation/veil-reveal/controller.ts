/**
 * The `ds-veil-reveal` element: opening contract (tap or keyboard, scroll lock, focus, fallback by
 * time and `envelope:opened`) around the veil scene. Without motion, without WebGL or with the
 * scene not ready, the overlay simply fades into the page.
 */
import { isVisualCaptureMode } from '@/lib/invitation/visual-capture-mode';
import {
	buildRevealStorageKey,
	buildRevealStoredValue,
	holdPageAtTopWhileGated,
	isStoredRevealFresh,
	shouldRespectStoredReveal,
} from '@/lib/invitation/reveal-manager';
import type { EnvelopeVeil } from '@/lib/schemas/content/envelope.schema';
import type { CoverCopy } from './cover';
import { VeilRenderer } from './renderer';
import { buildScene } from './scene';
import { VEIL_DURATION, VEIL_FADE_SECONDS, VEIL_HANDOVER } from './timeline';

/** Longest wait after the tap for a scene that is still loading. */
const READY_TIMEOUT_MS = 4000;
const RESIZE_SETTLE_MS = 200;
const FALLBACK_MARGIN_MS = 800;

function parseConfig(value: string | undefined): EnvelopeVeil {
	try {
		return value ? (JSON.parse(value) as EnvelopeVeil) : {};
	} catch {
		return {};
	}
}

class DsVeilReveal extends HTMLElement {
	private root!: HTMLElement;
	private button: HTMLButtonElement | null = null;
	private renderer: VeilRenderer | null = null;
	private cover: CoverCopy | null = null;
	private scene: Promise<boolean> = Promise.resolve(false);
	private size = '';
	private builds = 0;
	/** Seconds since the tap; negative while closed. */
	private time = -1;
	private clock = 0;
	private frame = 0;
	private lastFrame = 0;
	private requested = false;
	private handedOver = false;
	private focusWasInside = false;
	private releaseScrollHold = () => {};
	private timers: number[] = [];
	private resizeTimer = 0;
	private readonly stillCapture = isVisualCaptureMode();

	connectedCallback() {
		const { eventSlug, previewState } = this.dataset;
		const root = this.closest<HTMLElement>('.event-theme-wrapper[data-event-slug]');
		if (!eventSlug || !root) return;
		this.root = root;
		this.button = this.querySelector('[data-veil-open]');

		if (previewState === 'opened') {
			root.dataset.revealState = 'revealed';
			document.documentElement.classList.remove('envelope-open');
			this.hidden = true;
			return;
		}
		if (previewState === 'letter') {
			this.classList.add('is-letter-held');
			root.dataset.revealState = 'letter-held';
			document.documentElement.classList.add('envelope-open');
			this.scene = this.build();
			return;
		}

		const params = new URLSearchParams(window.location.search);
		const storedOpened = (() => {
			try {
				return isStoredRevealFresh(localStorage.getItem(buildRevealStorageKey(eventSlug)));
			} catch {
				return false;
			}
		})();
		if (
			params.get('skipEnvelope') === 'true' ||
			shouldRespectStoredReveal({
				isDemo: root.dataset.isDemo === 'true',
				forceEnvelope: params.get('forceEnvelope') === 'true',
				storedOpened,
			})
		) {
			this.handOver();
			this.finish();
			return;
		}

		document.documentElement.classList.add('envelope-open');
		this.releaseScrollHold = holdPageAtTopWhileGated();
		this.button?.addEventListener('click', () => void this.open());
		window.addEventListener('resize', this.onResize);
		this.querySelector('canvas')?.addEventListener('webglcontextlost', this.onContextLost);
		this.scene = this.build();
	}

	disconnectedCallback() {
		this.stop();
		window.removeEventListener('resize', this.onResize);
	}

	private async build(): Promise<boolean> {
		const build = ++this.builds;
		const hero = this.root.querySelector<HTMLElement>('#inicio');
		const canvas = this.querySelector('canvas');
		const layer = this.querySelector<HTMLElement>('.veil__cover');
		if (!hero || !canvas || !layer || !('DecompressionStream' in window)) {
			return this.useStillCover();
		}
		this.size = `${window.innerWidth}x${window.innerHeight}`;
		try {
			this.renderer ??= new VeilRenderer(canvas);
			const cover = await buildScene(
				this.renderer,
				hero,
				layer,
				parseConfig(this.dataset.veil),
			);
			if (build !== this.builds) return false;
			this.cover = cover;
			this.renderer.draw(-1, this.clock);
			this.dataset.veilReady = 'true';
			// Capture tooling needs a still frame.
			if (!this.stillCapture && !this.matchesReducedMotion()) this.start();
			return true;
		} catch (error) {
			console.warn('[veil] falling back to a fade', error);
			return build === this.builds ? this.useStillCover() : false;
		}
	}

	private useStillCover(): false {
		this.stop();
		delete this.dataset.veilReady;
		this.dataset.veilState = 'fallback';
		return false;
	}

	private matchesReducedMotion(): boolean {
		return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	private readonly onResize = () => {
		window.clearTimeout(this.resizeTimer);
		this.resizeTimer = window.setTimeout(() => {
			const size = `${window.innerWidth}x${window.innerHeight}`;
			if (this.requested || this.hidden || size === this.size) return;
			delete this.dataset.veilReady;
			this.scene = this.build();
		}, RESIZE_SETTLE_MS);
	};

	private readonly onContextLost = () => {
		this.useStillCover();
		if (this.requested) this.fade();
	};

	private async open() {
		if (this.requested) return;
		this.requested = true;
		const { eventSlug = '' } = this.dataset;
		this.focusWasInside = this.contains(document.activeElement);
		if (this.button) {
			this.button.disabled = true;
			this.button.setAttribute('aria-disabled', 'true');
		}
		// Inside the tap, so the music player can start with the user's activation.
		window.dispatchEvent(new CustomEvent('envelope:open-requested', { detail: { eventSlug } }));
		if (this.root.dataset.isDemo !== 'true') {
			try {
				localStorage.setItem(buildRevealStorageKey(eventSlug), buildRevealStoredValue());
			} catch {
				// Ignore localStorage access errors
			}
		}

		if (this.matchesReducedMotion()) {
			this.fade();
			return;
		}
		this.dataset.veilState = this.dataset.veilReady ? 'opening' : 'loading';
		const ready = await Promise.race([
			this.scene,
			new Promise<boolean>((resolve) =>
				this.timers.push(window.setTimeout(() => resolve(false), READY_TIMEOUT_MS)),
			),
		]);
		if (this.handedOver) return;
		if (!ready) {
			this.fade();
			return;
		}
		this.dataset.veilState = 'opening';
		this.time = 0;
		this.start();
		// Animation frames stop in background tabs.
		this.timers.push(
			window.setTimeout(() => this.finish(), VEIL_DURATION * 1000 + FALLBACK_MARGIN_MS),
		);
	}

	private start() {
		if (this.frame) return;
		this.lastFrame = performance.now();
		this.frame = window.requestAnimationFrame(this.tick);
	}

	private stop() {
		window.cancelAnimationFrame(this.frame);
		this.frame = 0;
	}

	private readonly tick = (now: number) => {
		const delta = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
		this.lastFrame = now;
		this.clock += delta;
		if (this.time >= 0) {
			this.time = Math.min(VEIL_DURATION, this.time + delta);
			this.cover?.paint(this.time);
			this.style.setProperty('--veil-time', this.time.toFixed(3));
			if (this.time >= VEIL_HANDOVER) this.handOver();
		}
		this.renderer?.draw(this.time, this.clock);
		if (this.time >= VEIL_DURATION) {
			this.finish();
			return;
		}
		this.frame = window.requestAnimationFrame(this.tick);
	};

	private fade() {
		this.stop();
		this.style.setProperty('--veil-exit', `${VEIL_FADE_SECONDS}s`);
		this.handOver();
		this.timers.push(window.setTimeout(() => this.finish(), VEIL_FADE_SECONDS * 1000));
	}

	/** Shows the real page under the overlay, which starts fading out. */
	private handOver() {
		if (this.handedOver) return;
		this.handedOver = true;
		this.releaseScrollHold();
		document.documentElement.classList.remove('envelope-open');
		this.root.dataset.veilDone = 'true';
		this.root.dataset.revealState = 'revealed';
		this.classList.add('is-leaving');
	}

	private finish() {
		if (this.hidden) return;
		this.handOver();
		this.stop();
		this.timers.forEach((timer) => window.clearTimeout(timer));
		window.removeEventListener('resize', this.onResize);
		const moveFocus = this.focusWasInside || this.contains(document.activeElement);
		this.hidden = true;
		this.renderer?.dispose();
		this.renderer = null;
		this.querySelector('.veil__cover')?.replaceChildren();
		const hero = this.root.querySelector<HTMLElement>('#inicio');
		if (moveFocus && hero) {
			if (!hero.hasAttribute('tabindex')) hero.setAttribute('tabindex', '-1');
			hero.focus({ preventScroll: true });
		}
		window.dispatchEvent(
			new CustomEvent('envelope:opened', { detail: { eventSlug: this.dataset.eventSlug } }),
		);
	}
}

if (!customElements.get('ds-veil-reveal')) {
	customElements.define('ds-veil-reveal', DsVeilReveal);
}
