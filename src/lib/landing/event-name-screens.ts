/**
 * The two name screens of a sales page (`EventNameScreens.astro`): the envelope that opens on the
 * typed name, and the covers of the demos with that same name (`EventNameStyles.astro`).
 */
import {
	buildNamedChatUrl,
	cleanName,
	keepName,
	readChatPhone,
	readKeptName,
	SAMPLE_NAME,
} from '@/lib/landing/named-quote';

/** Film time at which the sheet rests in front of the camera. */
const LETTER_AT_S = 3.6;
/** Longest wait for the first moving frame before the still letter takes over. */
const START_DEADLINE_MS = 2500;
/** Longest wait for the whole opening once it moves. */
const LETTER_DEADLINE_MS = 6500;
/** Codec named so a phone without AV1 goes straight to the MP4. */
const WEBM_TYPE = 'video/webm; codecs="av01.0.08M.08"';
const SWIPE_PX = 45;
const WIPE = { duration: 520, easing: 'cubic-bezier(0.7, 0, 0.15, 1)' };
const WRITE = { duration: 900, easing: 'cubic-bezier(0.45, 0.05, 0.4, 1)' };
const SHEEN = { duration: 1300, easing: 'ease-in-out' };
/** The name starts once the new cover has mostly arrived. */
const WRITE_AFTER_WIPE_MS = 320;
/** Share of the phone on screen before its name is written for the first time. */
const SEEN = 0.45;
const NAME_FACES = ['400 100px "Pinyon Script"', '500 100px "Cormorant Garamond Variable"'];

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function find<T extends HTMLElement>(root: ParentNode, selector: string): T {
	const element = root.querySelector<T>(selector);
	if (!element) throw new Error(`The name screens need ${selector}.`);
	return element;
}

/** Width of a name in ems of the face of its element; CSS turns it into the largest size that fits. */
function measureEms(element: HTMLElement, text: string): number {
	const context = document.createElement('canvas').getContext('2d');
	if (!context) return text.length * 0.5;
	const { fontFamily, fontWeight } = getComputedStyle(element);
	context.font = `${fontWeight} 100px ${fontFamily}`;
	const box = context.measureText(text);
	return Math.max(box.width, box.actualBoundingBoxLeft + box.actualBoundingBoxRight) / 100;
}

const setEms = (element: HTMLElement, text: string) =>
	element.style.setProperty('--name-ems', Math.max(measureEms(element, text), 1).toFixed(2));

function mountEnvelope(
	stage: HTMLElement,
	{ onName, onOpen }: { onName: (name: string) => void; onOpen: () => void },
) {
	const form = find<HTMLFormElement>(stage, 'form');
	const input = find<HTMLInputElement>(form, 'input');
	const film = find<HTMLVideoElement>(stage, 'video');
	const still = find<HTMLImageElement>(stage, '[data-letter-still] img');
	const letter = find(stage, '[data-letter]');
	const written = find(letter, '[data-letter-name]');
	const wide = window.matchMedia(film.dataset.wideMedia ?? '');
	let deadline = 0;

	const loadFilm = () => {
		const cut = wide.matches ? 'wide' : 'tall';
		if (reducedMotion.matches || film.dataset.cut === cut) return;
		film.dataset.cut = cut;
		film.replaceChildren(
			...[
				{ src: film.dataset[`${cut}Webm`], type: WEBM_TYPE },
				{ src: film.dataset[`${cut}Mp4`], type: 'video/mp4' },
			].map(({ src, type }) =>
				Object.assign(document.createElement('source'), { src, type }),
			),
		);
		film.preload = 'auto';
		film.load();
	};

	const read = () => {
		if (stage.dataset.state !== 'opening') return;
		window.clearTimeout(deadline);
		stage.dataset.state = 'open';
		// Keyboard and screen reader land on the letter; its buttons come next.
		letter.focus({ preventScroll: true });
	};
	const showStill = () => {
		if (stage.dataset.state !== 'opening') return;
		window.clearTimeout(deadline);
		film.pause();
		stage.dataset.still = '';
		still.loading = 'eager';
		// The words wait for their paper, unless the picture never arrives.
		void Promise.race([
			still.decode().catch(() => undefined),
			new Promise((resolve) => window.setTimeout(resolve, 1500)),
		]).then(read);
	};

	const show = (name: string) => {
		const text = name || SAMPLE_NAME;
		written.textContent = text;
		setEms(written, text);
	};

	form.addEventListener('submit', (event) => {
		event.preventDefault();
		const name = cleanName(input.value);
		onName(name);
		input.blur();
		stage.dataset.state = 'opening';
		onOpen();
		if (reducedMotion.matches) return showStill();
		loadFilm();
		film.currentTime = 0;
		deadline = window.setTimeout(showStill, START_DEADLINE_MS);
		film.play().catch(showStill);
	});
	film.addEventListener('playing', () => {
		if (stage.dataset.state !== 'opening' || 'still' in stage.dataset) return;
		stage.dataset.playing = '';
		window.clearTimeout(deadline);
		deadline = window.setTimeout(showStill, LETTER_DEADLINE_MS);
	});
	film.addEventListener('timeupdate', () => {
		if (film.currentTime > LETTER_AT_S && !('still' in stage.dataset)) read();
	});
	film.addEventListener('ended', read);
	input.addEventListener('focus', () => {
		loadFilm();
		onOpen();
	});
	// Whoever scrolls on without opening the envelope keeps the name too.
	input.addEventListener('input', () => onName(cleanName(input.value)));

	find(stage, '[data-name-again]').addEventListener('click', () => {
		stage.dataset.state = 'closed';
		delete stage.dataset.still;
		delete stage.dataset.playing;
		film.pause();
		input.focus();
		input.select();
	});

	// A turned screen needs the other cut; an open letter moves to the still, which has both.
	wide.addEventListener('change', () => {
		if (!film.dataset.cut) return;
		if (stage.dataset.state === 'closed') return loadFilm();
		film.pause();
		stage.dataset.still = '';
		if (stage.dataset.state === 'opening') showStill();
		delete film.dataset.cut;
	});

	return {
		show: (name: string) => {
			show(name);
			if (cleanName(input.value) !== name) input.value = name;
		},
	};
}

function mountStyles(
	stage: HTMLElement,
	{ onName, onFocus }: { onName: (name: string) => void; onFocus: () => void },
) {
	const input = find<HTMLInputElement>(stage, 'input');
	const status = find(stage, '[data-style-status]');
	const styles = [...stage.querySelectorAll<HTMLElement>('[data-style]')];
	const picks = [...stage.querySelectorAll<HTMLButtonElement>('[data-style-pick]')];
	const names = styles.map((style) => find(style, '[data-style-written]'));
	const sheen = find(stage, '[data-sheen]');
	let current = 0;
	let running: Animation[] = [];

	/** Uncovers the name from left to right, as a pen would. */
	const writeName = (delay = 0) =>
		names[current]?.animate(
			[{ clipPath: 'inset(-40% 100% -40% -20%)' }, { clipPath: 'inset(-40% -20%)' }],
			{ ...WRITE, delay, fill: 'backwards' },
		);

	const go = (next: number) => {
		const target = (next + styles.length) % styles.length;
		const entering = styles[target];
		if (target === current || !entering) return;
		running.forEach((animation) => {
			animation.cancel();
		});
		running = [];
		const moving = !reducedMotion.matches;
		styles.forEach((style, index) => {
			style.classList.toggle('is-current', index === target);
			// Only a wipe needs the previous cover behind the new one.
			style.classList.toggle('is-leaving', moving && index === current);
		});
		picks.forEach((pick, index) => pick.setAttribute('aria-pressed', String(index === target)));
		stage.dataset.tone = entering.dataset.style;
		const previous = current;
		current = target;
		status.textContent = `Estilo ${entering.dataset.styleName}`;
		if (!moving) return;
		const wipe = find(entering, '[data-style-screen]').animate(
			[
				{ clipPath: next > previous ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' },
				{ clipPath: 'inset(0)' },
			],
			WIPE,
		);
		wipe.onfinish = () =>
			styles.forEach((style) => {
				style.classList.remove('is-leaving');
			});
		running = [
			wipe,
			writeName(WRITE_AFTER_WIPE_MS),
			sheen.animate(
				[
					{ opacity: 0, transform: 'translateX(-100%)' },
					{ opacity: 1, offset: 0.4 },
					{ opacity: 0, transform: 'translateX(240%)' },
				],
				SHEEN,
			),
		].filter((animation) => animation !== undefined);
	};

	picks.forEach((pick, index) => pick.addEventListener('click', () => go(index)));
	stage.querySelectorAll<HTMLButtonElement>('[data-style-step]').forEach((button) => {
		button.addEventListener('click', () => go(current + Number(button.dataset.styleStep)));
	});

	input.addEventListener('focus', onFocus);
	input.addEventListener('input', () => onName(cleanName(input.value)));
	input.addEventListener('keydown', (event) => {
		if (event.key === 'Enter') input.blur();
	});

	let start: Touch | undefined;
	stage.addEventListener(
		'touchstart',
		(event) => {
			start = event.touches.length === 1 ? event.touches[0] : undefined;
		},
		{ passive: true },
	);
	stage.addEventListener(
		'touchend',
		(event) => {
			const end = event.changedTouches[0];
			if (!start || !end) return;
			const x = end.clientX - start.clientX;
			const y = end.clientY - start.clientY;
			start = undefined;
			if (Math.abs(x) > SWIPE_PX && Math.abs(x) > Math.abs(y)) go(current + (x < 0 ? 1 : -1));
		},
		{ passive: true },
	);
	document.addEventListener('keydown', (event) => {
		const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
		if (
			event.target instanceof Element &&
			event.target.closest('input, textarea, select, dialog')
		)
			return;
		const box = stage.getBoundingClientRect();
		const middle = window.innerHeight / 2;
		if (box.top < middle && box.bottom > middle) go(current + step);
	});

	// The first cover arrives with its name still to be written.
	if (!reducedMotion.matches && 'IntersectionObserver' in window) {
		stage.dataset.waiting = '';
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				observer.disconnect();
				delete stage.dataset.waiting;
				const writing = writeName(250);
				if (writing) running.push(writing);
			},
			{ threshold: SEEN },
		);
		observer.observe(find(stage, '.is-current [data-style-screen]'));
	}

	return {
		show: (name: string) => {
			const text = name || SAMPLE_NAME;
			if (cleanName(input.value) !== name) input.value = name;
			names.forEach((element) => {
				element.textContent = text;
				setEms(element, text);
			});
		},
	};
}

export function mountEventNameScreens(root: HTMLElement): void {
	let name = readKeptName();
	let phone: string | null = null;
	let asking = false;

	/** The prerendered page does not know the number, so it asks once a name is being written. */
	const askPhone = async () => {
		if (phone || asking) return;
		const link = document.querySelector<HTMLAnchorElement>('a.whatsapp-button');
		phone = link && readChatPhone(link.href);
		if (phone) return;
		asking = true;
		try {
			const response = await fetch('/api/whatsapp?as=json');
			const answer: unknown = response.ok ? await response.json() : null;
			if (answer && typeof answer === 'object' && 'phone' in answer) {
				phone = String(answer.phone).replace(/\D/g, '') || null;
			}
		} catch {
			// Without the number the links still open the chat, only without the name.
		} finally {
			asking = false;
		}
	};

	const onName = (next: string) => {
		name = next;
		keepName(name);
		draw();
	};
	const envelope = mountEnvelope(find(root, '[data-envelope]'), {
		onName,
		onOpen: () => void askPhone(),
	});
	const styles = mountStyles(find(root, '[data-styles]'), {
		onName,
		onFocus: () => void askPhone(),
	});
	const draw = () => {
		envelope.show(name);
		styles.show(name);
	};
	draw();
	// The first measure may use the fallback faces.
	void Promise.all(NAME_FACES.map((face) => document.fonts.load(face))).then(draw);
	if (name) void askPhone();

	// Every chat link of the page carries the name, also those of the sections below. On `document`,
	// after the tracking listener of `body` has added its folio to the link. The name goes straight to
	// the new tab: a link of the page would show it to any analytics listener.
	document.addEventListener('click', (event) => {
		if (!name || !phone || !(event.target instanceof Element)) return;
		const link = event.target.closest<HTMLAnchorElement>('a.whatsapp-button');
		if (!link) return;
		event.preventDefault();
		window.open(buildNamedChatUrl(link.href, phone, name), '_blank', 'noopener,noreferrer');
	});
}
