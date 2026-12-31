/*
 * The name a visitor typed on a sales page, in place of the sample one of a demo. Runs inline before
 * the invitation is parsed and rewrites each piece as it arrives, so the sample name is never painted.
 * The name is personal data: it stays in this browser and never enters a link of the page.
 * `DemoOwnName.astro` prints this file as it is and says which names belong to the demo.
 */
(function () {
	const { dataset } = document.currentScript;
	let name = '';
	try {
		name = (window.sessionStorage.getItem(dataset.key) || '').trim();
	} catch {
		// Storage can be blocked: the demo keeps its sample name.
	}
	if (!name) return;

	const TEXTS = ['alt', 'aria-label', 'data-gallery-alt', 'placeholder', 'title'];
	const INITIALS =
		'.event-header__title-initials, .itinerary__program-monogram, .jewel-case__initials, .kp__seal-echo, .kp__seal-text';
	const SPLIT_NAMES =
		'.invitation-hero__title, .framed-portrait-hero__name, .closing-name, .gallery-section__title';
	const PARTICLES = ['de', 'del', 'la', 'las', 'los', 'y'];
	/** Same limit as `KeepsakePass.astro`: past it the pass sets the name smaller. */
	const LONG_PASS_NAME = 18;

	const forms = JSON.parse(dataset.forms);
	const words = name.split(' ');
	// The typed name is one of the forms, so a text already rewritten stays as it is even when the
	// typed name contains the sample one. Letters around it are checked by hand: `\b` ignores accents.
	const pattern = [...new Set([name, ...forms])]
		.sort((a, b) => b.length - a.length)
		.map((form) => form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
		.join('|');
	const names = new RegExp(`(^|[^\\p{L}])(?:${pattern})(?!\\p{L})`, 'gu');
	const rename = (text, as = name) => text.replace(names, (_, before) => before + as);
	const flat = (text) => text.replace(/\s+/g, ' ').trim();
	const textsOf = (host) => {
		const texts = [];
		const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) texts.push(walker.currentNode);
		return texts;
	};

	/** As many letters as the demo shows, with the mark it puts between them. */
	const initialsLike = (sample) => {
		const letters = sample.match(/\p{L}/gu) || [];
		const between = letters.length > 1 ? sample.replace(/\p{L}/gu, '') : '';
		return words
			.filter((word) => /^\p{L}/u.test(word) && !PARTICLES.includes(word))
			.slice(0, letters.length)
			.map((word) => word.charAt(0).toLocaleUpperCase('es'))
			.join(between);
	};

	/** One copy of `sample` per word, with the spaces between them. */
	const eachWord = (sample, list, dress) =>
		list.flatMap((word, index) => {
			const copy = sample.cloneNode(false);
			copy.textContent = word;
			dress?.(copy, index);
			return index ? [' ', copy] : [copy];
		});

	const writeText = (node) => {
		const next = rename(node.data);
		if (next === node.data) return;
		node.data = next;
		node.parentElement
			.closest('.kp__celeb')
			?.classList.toggle('kp__celeb--long', name.length > LONG_PASS_NAME);
	};

	/** A name or title laid out in several pieces: the pieces are dealt again for the typed name. */
	const deal = (host) => {
		// Joined with spaces: a line break may be all that separates the pieces.
		const text = flat(
			textsOf(host)
				.map((node) => node.data)
				.join(' '),
		);
		const next = rename(text);
		if (next === text) return;
		const heroWord = host.querySelector('.invitation-hero__title-word');
		const lead = host.querySelector('[class$="-lead"], [class$="__lead"]');
		const word = host.querySelector('.word');
		if (heroWord) {
			const line = heroWord.parentElement;
			heroWord.className = 'invitation-hero__title-word';
			line.replaceChildren(...eachWord(heroWord, words));
			host.replaceChildren(line);
		} else if (lead) {
			lead.textContent = next;
			host.replaceChildren(lead);
		} else if (word) {
			const first = Number(word.style.getPropertyValue('--i')) || 0;
			const dress = (copy, index) => copy.style.setProperty('--i', String(first + index));
			host.replaceChildren(...eachWord(word, next.split(' '), dress));
		} else textsOf(host).forEach(writeText);
	};

	/** A calendar link React wrote with the typed name gets the sample back; a tap puts it again. */
	const clearLink = (link) => {
		const url = new URL(link.href);
		for (const [key, value] of [...url.searchParams]) {
			url.searchParams.set(key, value.split(name).join(forms[0]));
		}
		link.href = url.href;
	};

	const writeAttributes = (element) => {
		for (const attribute of TEXTS) {
			const text = element.getAttribute(attribute);
			if (text) {
				const next = rename(text);
				if (next !== text) element.setAttribute(attribute, next);
			}
		}
		const family = element.getAttribute('data-family-initials');
		if (family) element.setAttribute('data-family-initials', initialsLike(family));
		// What React will draw, changed with its server markup so both still match.
		if (element.localName === 'astro-island') {
			const props = element.getAttribute('props') || '';
			const next = rename(props, JSON.stringify(name).slice(1, -1));
			if (next !== props) element.setAttribute('props', next);
		}
		if (element.matches('a.rsvp__calendar-option')) clearLink(element);
	};

	/** Still being parsed: nothing follows it yet, so its text may be half a name. */
	const isOpen = (node) => {
		if (document.readyState !== 'loading') return false;
		for (let at = node; at && at !== document.body; at = at.parentNode) {
			if (at.nextSibling) return false;
		}
		return true;
	};

	let held = new Set();
	const write = (node) => {
		const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
		if (!element?.isConnected || element.closest('script, style')) return;
		const whole = element.closest(`${SPLIT_NAMES}, ${INITIALS}`);
		const target = whole || node;
		if (target.nodeType === Node.TEXT_NODE || whole) {
			if (isOpen(target)) {
				if (flat(target.textContent)) {
					element.style.visibility = 'hidden';
					held.add([target, element]);
				}
				return;
			}
		}
		if (!whole) {
			if (node.nodeType === Node.TEXT_NODE) writeText(node);
			return;
		}
		if (whole.matches(INITIALS)) {
			const next = initialsLike(whole.textContent.trim());
			if (next !== whole.textContent.trim()) whole.textContent = next;
			return;
		}
		deal(whole);
	};

	const sweep = (node) => {
		if (node.nodeType === Node.TEXT_NODE) return write(node);
		if (node.nodeType !== Node.ELEMENT_NODE) return;
		const pieces = [];
		const walker = document.createTreeWalker(
			node,
			NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
		);
		do pieces.push(walker.currentNode);
		while (walker.nextNode());
		for (const piece of pieces) {
			if (piece.nodeType === Node.TEXT_NODE) write(piece);
			else writeAttributes(piece);
		}
	};

	const release = () => {
		const waiting = held;
		held = new Set();
		for (const [target, element] of waiting) {
			element.style.removeProperty('visibility');
			sweep(target);
		}
	};

	const read = (records) => {
		if (held.size) release();
		for (const { type, target, addedNodes } of records) {
			if (type === 'childList') addedNodes.forEach(sweep);
			else if (type === 'characterData') write(target);
			else writeAttributes(target);
		}
		// Its own changes are not news.
		observer.takeRecords();
	};
	const observer = new MutationObserver(read);
	observer.observe(document.body, {
		attributes: true,
		attributeFilter: TEXTS,
		characterData: true,
		childList: true,
		subtree: true,
	});
	// The last pieces of the page have nothing after them that says they are whole.
	document.addEventListener('readystatechange', () => read(observer.takeRecords()));
	document.documentElement.dataset.ownName = '';
	// The covers fit it in their line (`styles/tools/_own-name.scss`); a capital takes twice the room.
	const room = (text) => String(text.length + (text.match(/\p{Lu}/gu) || []).length);
	const { style } = document.documentElement;
	style.setProperty('--own-name-length', room(name));
	style.setProperty('--own-name-word', String(Math.max(...words.map(room))));
	// For the monograms a stylesheet draws.
	style.setProperty('--own-name-initials', JSON.stringify(initialsLike('XV')));
})();
