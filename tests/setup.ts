// tests/setup.ts
// Extra Jest setup for the `jsdom` project only: React Testing Library matchers and browser
// mocks. Everything shared with the `node` project lives in tests/setup-node.ts.

import '@testing-library/jest-dom';
import './setup-node';

// Mock window.matchMedia for responsive component tests
Object.defineProperty(window, 'matchMedia', {
	writable: true,
	value: jest.fn().mockImplementation((query: string) => ({
		matches: false,
		media: query,
		onchange: null,
		addListener: jest.fn(), // Deprecated but still used by some libs
		removeListener: jest.fn(),
		addEventListener: jest.fn(),
		removeEventListener: jest.fn(),
		dispatchEvent: jest.fn(),
	})),
});

// Mock window.scrollTo for JSDOM compatibility (not implemented by jsdom)
window.scrollTo = jest.fn();

// Mock HTMLAudioElement for MusicPlayer tests (guarded)
if (window.HTMLAudioElement?.prototype) {
	window.HTMLAudioElement.prototype.play = jest.fn().mockResolvedValue(undefined);
	window.HTMLAudioElement.prototype.pause = jest.fn();
	window.HTMLAudioElement.prototype.load = jest.fn();
}
