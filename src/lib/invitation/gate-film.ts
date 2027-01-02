/** The film some gates play over the closed page: which cut a screen loads, and its deadlines. */

/** Screens from this ratio up play the wide cut; keep in step with the reveal stylesheets. */
export const GATE_FILM_WIDE_QUERY = '(min-aspect-ratio: 4/5)';
/** The still life changes cut earlier: its words need the wide picture from a tablet up. */
export const STILL_LIFE_WIDE_QUERY = '(min-aspect-ratio: 5/8)';
/** Longest wait for the first moving frame before the gate goes on without the film. */
export const FILM_START_DEADLINE_MS = 1800;
/** Slack over the film's own length before a stalled film is given up. */
export const FILM_STALL_SLACK_MS = 2500;

/**
 * The WebM cuts are AV1 (Main, level 4.0, 8 bit). Naming the codec lets a phone without an AV1
 * decoder go straight to the MP4 instead of starting a film it cannot play.
 */
const WEBM_TYPE = 'video/webm; codecs="av01.0.08M.08"';

/**
 * Loads the cut for this screen while the gate waits, and the other one if the screen turns.
 * Returns the function that settles on the current cut, to call when the film starts.
 */
export function prepareFilm(
	film: HTMLVideoElement | null,
	plays: boolean,
	wideQuery = GATE_FILM_WIDE_QUERY,
): () => void {
	if (!film || !plays) return () => {};
	const wide = window.matchMedia(wideQuery);

	const loadCut = () => {
		const { webm, mp4, wideWebm, wideMp4 } = film.dataset;
		const isWide = wide.matches && Boolean(wideWebm);
		const sources = [
			{ src: isWide ? wideWebm : webm, type: WEBM_TYPE },
			{ src: isWide ? wideMp4 : mp4, type: 'video/mp4' },
		];
		film.replaceChildren(
			...sources.flatMap(({ src, type }) => {
				if (!src) return [];
				const source = document.createElement('source');
				source.src = src;
				source.type = type;
				return [source];
			}),
		);
		film.preload = 'auto';
		film.load();
	};
	loadCut();
	wide.addEventListener('change', loadCut);
	return () => wide.removeEventListener('change', loadCut);
}
