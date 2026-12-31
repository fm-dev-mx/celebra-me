import { XV_PAGE } from '@/data/event-pages.data';
import {
	addNameToMessage,
	buildNamedChatUrl,
	cleanName,
	keepName,
	NAME_MAX_LENGTH,
	readChatPhone,
	readKeptName,
} from '@/lib/landing/named-quote';

const PHONE = '5216681234567';
const textOf = (href: string) => new URL(href).searchParams.get('text');

describe('WhatsApp quote with a typed name', () => {
	it('keeps the name readable: single spaces, no control characters, a bounded length', () => {
		expect(cleanName('  María \n  Fernanda\u200b ')).toBe('María Fernanda');
		expect(cleanName('   ')).toBe('');
		expect(cleanName('Ana '.repeat(20)).length).toBeLessThanOrEqual(NAME_MAX_LENGTH);
	});

	it('writes the name before the campaign reference of the page', () => {
		expect(addNameToMessage(XV_PAGE.message, 'Sofía')).toMatch(
			/ a nombre de Sofía\. Ref\. XV-PAGINA$/u,
		);
		expect(addNameToMessage(XV_PAGE.message, '')).toBe(XV_PAGE.message);
		expect(addNameToMessage('Hola', 'Sofía')).toBe('Hola a nombre de Sofía');
	});

	describe('kept for the way back from a demo', () => {
		const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
		const setWindow = (value: unknown) =>
			Object.defineProperty(globalThis, 'window', { value, configurable: true });
		afterEach(() => {
			if (original) Object.defineProperty(globalThis, 'window', original);
			else Reflect.deleteProperty(globalThis, 'window');
		});

		it('returns the last name of the tab, and forgets it when the field is emptied', () => {
			const items = new Map<string, string>();
			setWindow({
				sessionStorage: {
					getItem: (key: string) => items.get(key) ?? null,
					setItem: (key: string, value: string) => items.set(key, value),
					removeItem: (key: string) => items.delete(key),
				},
			});
			expect(readKeptName()).toBe('');
			keepName('Sofía');
			expect(readKeptName()).toBe('Sofía');
			keepName('');
			expect(items.size).toBe(0);
		});

		it('works without storage', () => {
			setWindow({
				get sessionStorage(): never {
					throw new Error('blocked');
				},
			});
			expect(() => keepName('Sofía')).not.toThrow();
			expect(readKeptName()).toBe('');
		});
	});

	it('takes the number only from a WhatsApp link', () => {
		expect(readChatPhone(`https://wa.me/${PHONE}?text=Hola`)).toBe(PHONE);
		expect(readChatPhone('https://www.celebra-me.com/api/whatsapp?text=Hola')).toBeNull();
	});

	it('keeps the folio and escapes a name that looks like part of the address', () => {
		const text = `${XV_PAGE.message}\nFolio CM-ABC123`;
		const href = `https://www.celebra-me.com/api/whatsapp?text=${encodeURIComponent(text)}`;
		const url = buildNamedChatUrl(href, PHONE, 'Ana & Lu#?text=x');
		expect(new URL(url).host).toBe('wa.me');
		expect(new URL(url).hash).toBe('');
		expect(textOf(url)).toBe(text.replace('. Ref. ', ' a nombre de Ana & Lu#?text=x. Ref. '));
	});
});
