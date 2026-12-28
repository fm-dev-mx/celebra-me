import { getMotionPreference } from '@/lib/invitation/reveal-manager';

const SKY_TILT_MAX_DEG = 3;

/** Leans the lantern sky a few degrees toward a fine pointer; touch keeps its own drift. */
export function mountSkyTilt(host: HTMLElement): () => void {
	const sky = host.querySelector<HTMLElement>('.storybook-sky');
	if (!sky || !window.matchMedia('(pointer: fine)').matches || getMotionPreference()) {
		return () => {};
	}
	let tiltFrame = 0;
	const onPointerMove = (event: PointerEvent) => {
		if (tiltFrame) return;
		tiltFrame = window.requestAnimationFrame(() => {
			tiltFrame = 0;
			const x = event.clientX / window.innerWidth - 0.5;
			const y = event.clientY / window.innerHeight - 0.5;
			sky.style.setProperty('--sky-tilt-x', `${(x * 2 * SKY_TILT_MAX_DEG).toFixed(2)}deg`);
			sky.style.setProperty('--sky-tilt-y', `${(-y * 2 * SKY_TILT_MAX_DEG).toFixed(2)}deg`);
		});
	};
	host.addEventListener('pointermove', onPointerMove);
	return () => {
		host.removeEventListener('pointermove', onPointerMove);
		window.cancelAnimationFrame(tiltFrame);
	};
}
