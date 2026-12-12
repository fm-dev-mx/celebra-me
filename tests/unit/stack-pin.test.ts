import { initStackPins, STACK_HEIGHT_PROPERTY } from '@/lib/invitation/stack-pin';

type ObserverCallback = (entries: { target: Element }[]) => void;

let observerCallback: ObserverCallback | null = null;
const observe = jest.fn();
const disconnect = jest.fn();

function mockResizeObserver(): void {
	(window as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
		constructor(callback: ObserverCallback) {
			observerCallback = callback;
		}
		observe = observe;
		disconnect = disconnect;
	};
}

function render(): HTMLElement {
	document.body.innerHTML = `
		<div id="invitation-sections-container">
			<div class="invitation-section-wrapper" data-section-kind="rsvp" data-intersection-anchor="stack"></div>
			<div class="invitation-section-wrapper" data-section-kind="memories" data-intersection="stack"></div>
		</div>`;
	return document.querySelector<HTMLElement>('[data-intersection-anchor="stack"]')!;
}

function setHeight(element: HTMLElement, height: number): void {
	Object.defineProperty(element, 'offsetHeight', { configurable: true, value: height });
}

afterEach(() => {
	observerCallback = null;
	observe.mockClear();
	disconnect.mockClear();
	delete (window as unknown as { ResizeObserver?: unknown }).ResizeObserver;
	document.body.innerHTML = '';
});

describe('initStackPins', () => {
	it('writes the source height and follows its resizes', () => {
		mockResizeObserver();
		const source = render();
		setHeight(source, 1291);

		const cleanup = initStackPins();
		expect(source.style.getPropertyValue(STACK_HEIGHT_PROPERTY)).toBe('1291px');
		expect(observe).toHaveBeenCalledWith(source);

		setHeight(source, 1400);
		observerCallback?.([{ target: source }]);
		expect(source.style.getPropertyValue(STACK_HEIGHT_PROPERTY)).toBe('1400px');

		cleanup();
		expect(disconnect).toHaveBeenCalled();
		expect(source.style.getPropertyValue(STACK_HEIGHT_PROPERTY)).toBe('');
	});

	it('leaves the source untouched without a stack anchor or ResizeObserver', () => {
		const source = render();
		setHeight(source, 1291);
		initStackPins()();
		expect(source.style.getPropertyValue(STACK_HEIGHT_PROPERTY)).toBe('');

		mockResizeObserver();
		document.body.innerHTML = '<div class="invitation-section-wrapper"></div>';
		initStackPins();
		expect(observe).not.toHaveBeenCalled();
	});
});
