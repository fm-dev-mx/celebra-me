/**
 * @jest-environment jsdom
 */
import { mountDemoOwnName, nameCalendarUrl } from '@/lib/invitation/demo-own-name';
import { keepName } from '@/lib/landing/named-quote';

const FORMS = ['Ivanna Mondragón Solórzano', 'Ivanna'];
const ICS = 'data:text/calendar;charset=utf-8,';

describe('calendar link with the typed name', () => {
	it('renames every value of a web calendar', () => {
		const href = `https://calendar.google.com/calendar/render?${new URLSearchParams({
			text: 'XV Años de Ivanna Mondragón Solórzano',
			details: 'Con Ivanna',
			dates: '20271016T190000',
		})}`;
		const { searchParams } = new URL(nameCalendarUrl(href, FORMS, 'Ana & Sofía'));
		expect(searchParams.get('text')).toBe('XV Años de Ana & Sofía');
		expect(searchParams.get('details')).toBe('Con Ana & Sofía');
		expect(searchParams.get('dates')).toBe('20271016T190000');
	});

	it('finds the sample name across a folded line and escapes the typed one', () => {
		const file =
			'BEGIN:VEVENT\r\nSUMMARY:XV Años de Ivanna Mondra\r\n gón Solórzano\r\nEND:VEVENT';
		const named = nameCalendarUrl(ICS + encodeURIComponent(file), FORMS, 'Ana, Sofía');
		expect(decodeURIComponent(named.slice(ICS.length))).toBe(
			'BEGIN:VEVENT\r\nSUMMARY:XV Años de Ana\\, Sofía\r\nEND:VEVENT',
		);
	});
});

describe('links that leave the demo', () => {
	const CHAT = `https://wa.me/5216681234567?text=${encodeURIComponent('Quiero una invitación así. Ref. XV-JOYERO-CIERRE')}`;
	const page = `<a class="demo-conversion__primary" data-track-event="whatsapp_contact_clicked" href="${CHAT}">WhatsApp</a>
		<a class="rsvp__calendar-option" href="https://calendar.google.com/calendar/render?text=XV+de+Ivanna">Google</a>`;
	const tap = (selector: string) => {
		const event = new MouseEvent('click', { bubbles: true, cancelable: true });
		document.querySelector(selector)!.dispatchEvent(event);
		return event.defaultPrevented;
	};
	const opened: string[] = [];

	beforeEach(() => {
		sessionStorage.clear();
		opened.length = 0;
		document.body.innerHTML = page;
		jest.spyOn(window, 'open').mockImplementation((url) => {
			opened.push(String(url));
			return null;
		});
		jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
			this: HTMLAnchorElement,
		) {
			opened.push(this.href);
		});
	});
	afterEach(() => jest.restoreAllMocks());

	it('stay as they are without a kept name', () => {
		mountDemoOwnName(FORMS);
		document.addEventListener('click', (event) => event.preventDefault(), { once: true });
		tap('.demo-conversion__primary');
		expect(opened).toEqual([]);
	});

	it('take the name when tapped, never in the page, and keep the reference', () => {
		keepName('María Fernanda');
		mountDemoOwnName(FORMS);
		expect(tap('.demo-conversion__primary')).toBe(true);
		expect(tap('.rsvp__calendar-option')).toBe(true);
		const [chat, calendar] = opened.map((url) => new URL(url).searchParams.get('text'));
		expect(chat).toBe(
			'Quiero una invitación así a nombre de María Fernanda. Ref. XV-JOYERO-CIERRE',
		);
		expect(calendar).toBe('XV de María Fernanda');
		expect(document.body.innerHTML).toBe(page);
	});
});
