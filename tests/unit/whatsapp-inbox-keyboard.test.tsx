import { renderHook } from '@testing-library/react';
import { useKeyboardRoom } from '@/components/dashboard/whatsapp/use-screen';

const PAGE_HEIGHT = 800;
const inboxHeight = () => document.documentElement.style.getPropertyValue('--inbox-height');
let view: EventTarget & { height: number; scale: number };

function showPage(height: number, scale = 1) {
	Object.assign(view, { height, scale });
	view.dispatchEvent(new Event('resize'));
}

beforeEach(() => {
	view = Object.assign(new EventTarget(), { height: PAGE_HEIGHT, scale: 1 });
	Object.defineProperty(window, 'visualViewport', { configurable: true, value: view });
	Object.defineProperty(document.documentElement, 'clientHeight', {
		configurable: true,
		value: PAGE_HEIGHT,
	});
	window.scrollTo = jest.fn() as never;
});

describe('room for the phone keyboard', () => {
	it('shrinks the inbox while the keyboard is open', () => {
		renderHook(() => useKeyboardRoom());
		showPage(460);
		expect(inboxHeight()).toBe('460px');
		expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
		showPage(PAGE_HEIGHT);
		expect(inboxHeight()).toBe('');
	});

	it.each([
		['the address bar', 740, 1],
		['a zoom', 400, 2],
	])('ignores %s', (_, height, scale) => {
		renderHook(() => useKeyboardRoom());
		showPage(height, scale);
		expect(inboxHeight()).toBe('');
	});

	it('leaves nothing behind when the page closes', () => {
		const { unmount } = renderHook(() => useKeyboardRoom());
		showPage(460);
		unmount();
		expect(inboxHeight()).toBe('');
		showPage(460);
		expect(inboxHeight()).toBe('');
	});
});
