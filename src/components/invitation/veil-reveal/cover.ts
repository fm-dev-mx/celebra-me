/**
 * A copy of the real cover laid over the veil canvas. It supplies the position, type and colour of
 * the names to embroider and is what the opening writes at the end, so handing over to the page
 * does not move anything.
 */
import type { EmbroideredWord } from './textures';
import { smooth } from './timeline';

// Word by word: a cover may break the first name, or set its surname in another size.
const NAME_SELECTOR =
	'.invitation-hero__title-word, .invitation-hero__title-line--surname, .invitation-hero__ampersand, .invitation-hero__secondary-name';

export interface CoverCopy {
	element: HTMLElement;
	words: () => EmbroideredWord[];
	/** Writes the names and brings in the rest of the cover at time `t`. */
	paint: (t: number) => void;
}

function readWord(name: HTMLElement): EmbroideredWord | null {
	const raw = name.textContent?.trim();
	if (!raw) return null;
	const style = getComputedStyle(name);
	const range = document.createRange();
	const source = name.firstChild;
	const start = source instanceof Text ? source.data.indexOf(raw) : -1;
	if (source && start >= 0) {
		range.setStart(source, start);
		range.setEnd(source, start + raw.length);
	} else {
		range.selectNodeContents(name);
	}
	const box = range.getBoundingClientRect();
	const text = style.textTransform === 'uppercase' ? raw.toLocaleUpperCase('es-MX') : raw;
	return {
		text,
		font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
		color: style.color,
		letterSpacing: Number.parseFloat(style.letterSpacing) || 0,
		fontSize: Number.parseFloat(style.fontSize),
		left: box.left,
		top: box.top,
		width: box.width,
		height: box.height,
	};
}

/** A cover may write the joining letter in place of its ampersand, which no range can measure. */
function readWritten(name: HTMLElement): EmbroideredWord | null {
	const written = getComputedStyle(name, '::before');
	const text = /^"([^"]+)"/u.exec(written.content)?.[1];
	if (!text) return readWord(name);
	const letter = document.createElement('span');
	letter.textContent = text;
	const { position, margin, font, letterSpacing, color } = written;
	Object.assign(letter.style, { position, margin, font, letterSpacing, color });
	name.prepend(letter);
	const word = readWord(letter);
	letter.remove();
	return word;
}

export function copyCover(hero: HTMLElement): CoverCopy {
	const element = hero.cloneNode(true) as HTMLElement;
	for (const node of [element, ...element.querySelectorAll<HTMLElement>('*')]) {
		node.removeAttribute('id');
		node.removeAttribute('data-screenshot');
		node.removeAttribute('data-screenshot-section');
	}
	element
		.querySelectorAll('picture, img, .invitation-hero__scroll-indicator')
		.forEach((node) => node.remove());
	element.classList.add('veil__hero');
	element.setAttribute('aria-hidden', 'true');
	element.inert = true;

	const shade = element.querySelector<HTMLElement>('.invitation-hero__background');
	const title = element.querySelector<HTMLElement>('.invitation-hero__title-wrapper');
	const details = element.querySelectorAll<HTMLElement>(
		'.invitation-hero__content > :not(.invitation-hero__title-wrapper)',
	);

	return {
		element,
		words: () =>
			[...element.querySelectorAll<HTMLElement>(NAME_SELECTOR)].flatMap(
				(name) => readWritten(name) ?? [],
			),
		paint: (t) => {
			if (shade) shade.style.opacity = String(smooth(1.2, 2.2, t));
			if (title) {
				const front = smooth(1.6, 2.4, t) * 135;
				const mask =
					front >= 135
						? 'none'
						: `linear-gradient(100deg, #000 ${front - 35}%, transparent ${front}%)`;
				title.style.opacity = front > 0 ? '1' : '0';
				title.style.maskImage = mask;
				title.style.setProperty('-webkit-mask-image', mask);
			}
			details.forEach((node) => {
				node.style.opacity = String(smooth(2.1, 2.75, t));
			});
		},
	};
}
