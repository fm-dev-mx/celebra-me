/**
 * @jest-environment jsdom
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KEPT_NAME_KEY } from '@/lib/landing/named-quote';

const SCRIPT = readFileSync(
	join(process.cwd(), 'src/lib/invitation/demo-own-name.inline.js'),
	'utf8',
);
const FORMS = ['Ivanna Mondragón Solórzano', 'Ivanna Mondragón', 'Ivanna'];
const root = document.documentElement;
/** Observers of earlier pages would keep rewriting this one. */
const observers: MutationObserver[] = [];
const settle = () => new Promise((resolve) => setTimeout(resolve));

/** Opens a demo page: the script runs first and the invitation arrives after it. */
async function openDemo(name: string | null, html: string, forms = FORMS): Promise<void> {
	sessionStorage.clear();
	if (name !== null) sessionStorage.setItem(KEPT_NAME_KEY, name);
	const script = document.createElement('script');
	script.dataset.key = KEPT_NAME_KEY;
	script.dataset.forms = JSON.stringify(forms);
	const current = jest.spyOn(document, 'currentScript', 'get').mockReturnValue(script);
	new Function(SCRIPT)();
	current.mockRestore();
	document.body.insertAdjacentHTML('beforeend', html);
	await settle();
}
const text = (selector: string) =>
	document.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();

describe('the typed name in the page of a demo', () => {
	const Observer = window.MutationObserver;

	beforeEach(() => {
		document.body.innerHTML = '';
		root.removeAttribute('data-own-name');
		root.removeAttribute('style');
		window.MutationObserver = class extends Observer {
			constructor(callback: MutationCallback) {
				super(callback);
				observers.push(this);
			}
		};
	});
	afterEach(() => {
		observers.splice(0).forEach((observer) => observer.disconnect());
		window.MutationObserver = Observer;
		jest.restoreAllMocks();
	});

	it('changes nothing without a kept name or with blocked storage', async () => {
		const html = '<p title="Ivanna">Ivanna Mondragón</p>';
		await openDemo(null, html);
		await openDemo('   ', html);
		jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		await openDemo('Ana', html);
		expect(document.body.innerHTML).toBe(html.repeat(3));
		expect(root.hasAttribute('data-own-name')).toBe(false);
		expect(root.hasAttribute('style')).toBe(false);
	});

	it('writes the name as typed in texts and in what a screen reader says', async () => {
		await openDemo(
			'María Fernanda',
			`<h2>Retratos de Ivanna</h2><p>Ivanna Mondragón Solórzano, Ivannas</p>
			<img alt="Ivanna Mondragón con su ramo"><section aria-label="Retrato de Ivanna"></section>
			<input placeholder="Un mensaje para Ivanna"><i data-gallery-alt="Ivanna"></i>`,
		);
		expect(text('h2')).toBe('Retratos de María Fernanda');
		expect(text('p')).toBe('María Fernanda, Ivannas');
		expect(document.querySelector('img')?.alt).toBe('María Fernanda con su ramo');
		expect(document.querySelector('section')?.getAttribute('aria-label')).toBe(
			'Retrato de María Fernanda',
		);
		expect(document.querySelector('input')?.placeholder).toBe('Un mensaje para María Fernanda');
		expect(document.querySelector('i')?.dataset.galleryAlt).toBe('María Fernanda');
	});

	it('leaves the names of the family alone', async () => {
		await openDemo('Ana', '<p>Gustavo Mondragón Lara</p>');
		expect(text('p')).toBe('Gustavo Mondragón Lara');
	});

	it('does not repeat a name that contains the sample one', async () => {
		await openDemo('Ivanna Paola', '<p>Ivanna</p>');
		const paragraph = document.querySelector('p')!;
		paragraph.setAttribute('title', 'Ivanna');
		paragraph.append(' y Ivanna');
		await settle();
		expect(text('p')).toBe('Ivanna Paola y Ivanna Paola');
		expect(paragraph.title).toBe('Ivanna Paola');
	});

	it('writes markup as text and dollar signs as they are', async () => {
		await openDemo('<b>$&</b>', '<p>Ivanna</p><h1 class="closing-name">Ivanna</h1>');
		expect(text('p')).toBe('<b>$&</b>');
		expect(text('h1')).toBe('<b>$&</b>');
		expect(document.querySelector('b')).toBeNull();
	});

	it('deals the pieces of a cover again, without the sample surnames', async () => {
		await openDemo(
			'María Fernanda',
			`<h1 class="invitation-hero__title"><span class="invitation-hero__title-line"><span
				class="invitation-hero__title-word invitation-hero__title-word--long">Ivanna</span></span
			><span class="invitation-hero__title-line--surname"><span
				class="invitation-hero__title-word">Mondragón</span> <span
				class="invitation-hero__title-word">Solórzano</span></span></h1>`,
		);
		const words = [...document.querySelectorAll('.invitation-hero__title-word')];
		expect(words.map((word) => word.textContent)).toEqual(['María', 'Fernanda']);
		expect(document.querySelector('.invitation-hero__title-line--surname')).toBeNull();
		expect(text('h1')).toBe('María Fernanda');
	});

	it('keeps the lead of a framed name and the order of an animated title', async () => {
		await openDemo(
			'Ana Sofía',
			`<h1 class="framed-portrait-hero__name"><span class="framed-portrait-hero__name-lead">Ivanna</span> Mondragón</h1>
			<h2 class="gallery-section__title"><span class="word" style="--i:0">Retratos</span> <span class="word" style="--i:1">de</span> <span class="word" style="--i:2">Ivanna</span></h2>`,
		);
		expect(text('h1')).toBe('Ana Sofía');
		expect(document.querySelectorAll('.framed-portrait-hero__name-lead')).toHaveLength(1);
		const words = [...document.querySelectorAll<HTMLElement>('.word')];
		expect(words.map((word) => [word.textContent, word.style.getPropertyValue('--i')])).toEqual(
			[
				['Retratos', '0'],
				['de', '1'],
				['Ana', '2'],
				['Sofía', '3'],
			],
		);
	});

	it.each([
		['Ana', 'A', 'A', 'A'],
		['maría de la luz', 'M', 'M·L', 'ML'],
		['María Guadalupe Isabel', 'M', 'M·G', 'MG'],
	])('takes the initials of %s in the format of each piece', async (name, one, dotted, two) => {
		await openDemo(
			name,
			`<b class="event-header__title-initials">I·M</b><b class="jewel-case__initials">I</b>
			<div data-family-initials="IM"></div>`,
		);
		expect(text('.event-header__title-initials')).toBe(dotted);
		expect(text('.jewel-case__initials')).toBe(one);
		expect(document.querySelector('div')?.dataset.familyInitials).toBe(two);
		expect(root.style.getPropertyValue('--own-name-initials')).toBe(`"${two}"`);
	});

	it('changes the props of an island with its markup, quotes included', async () => {
		const props = JSON.stringify({ celebrant: [0, 'Ivanna Mondragón'] });
		document.body.innerHTML = '';
		await openDemo('Ana "Nita"', '');
		const island = document.createElement('astro-island');
		island.setAttribute('props', props);
		document.body.append(island);
		await settle();
		expect(JSON.parse(island.getAttribute('props')!)).toEqual({ celebrant: [0, 'Ana "Nita"'] });
	});

	it('keeps the typed name out of the calendar links of the page', async () => {
		await openDemo(
			'Ana Paola',
			'<a class="rsvp__calendar-option" href="https://calendar.google.com/calendar/render?text=XV+de+Ana+Paola">Google</a>',
		);
		const href = document.querySelector('a')!.href;
		expect(new URL(href).searchParams.get('text')).toBe('XV de Ivanna Mondragón Solórzano');
	});

	it('sets a long name smaller on the pass', async () => {
		await openDemo('María Guadalupe Isabel', '<p class="kp__celeb">Ivanna</p>');
		expect(document.querySelector('.kp__celeb--long')).not.toBeNull();
	});

	it('says how long the name is, a capital counting twice', async () => {
		await openDemo('Ana Sofía', '');
		expect(root.hasAttribute('data-own-name')).toBe(true);
		expect(root.style.getPropertyValue('--own-name-length')).toBe('11');
		expect(root.style.getPropertyValue('--own-name-word')).toBe('6');
	});
});
