import { chatInitials, replyTimeLeft } from '@/lib/whatsapp/inbox-view';

const NOW = Date.parse('2026-12-29T18:00:00.000Z');
const inMinutes = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

describe('time left to reply', () => {
	it.each([
		[23 * 60 + 30, '23 h 30 min', '23 h', false],
		[4 * 60, '4 h', '4 h', false],
		[75, '1 h 15 min', '1 h 15 min', true],
	])('keeps the minutes only when they matter (%i min)', (minutes, label, short, isShort) => {
		expect(replyTimeLeft(inMinutes(minutes), NOW)).toEqual({
			label,
			shortLabel: short,
			hours: minutes / 60,
			isShort,
		});
	});

	it('never fills the clock past its 24 hours', () => {
		expect(replyTimeLeft(inMinutes(30 * 60), NOW)?.hours).toBe(24);
	});

	it('has nothing to show once the time ran out', () => {
		expect(replyTimeLeft(inMinutes(-1), NOW)).toBeNull();
		expect(replyTimeLeft(null, NOW)).toBeNull();
	});
});

describe('initials of a person', () => {
	it.each([
		['Ana López', 'AL'],
		['ángela', 'Á'],
		['Sofía Martínez de la Garza', 'SM'],
		['✨ Vale 💕', 'V'],
		['+52 614 000 0001', ''],
	])('%s → «%s»', (name, initials) => expect(chatInitials(name)).toBe(initials));
});
