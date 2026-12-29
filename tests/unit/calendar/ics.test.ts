import { describe, it, expect } from '@jest/globals';
import { generateIcsString } from '@/lib/calendar/ics';
import type { CalendarEventInput } from '@/lib/calendar/types';

function makeInput(overrides: Partial<CalendarEventInput> = {}): CalendarEventInput {
	return {
		title: 'Test Event',
		startsAt: '2026-12-12T18:00:00.000Z',
		...overrides,
	};
}

function unfold(ics: string): string {
	return ics.replace(/\r\n /g, '');
}

describe('generateIcsString', () => {
	it('generates a valid .ics with required fields', () => {
		const result = generateIcsString(makeInput());

		expect(result).toContain('BEGIN:VCALENDAR');
		expect(result).toContain('VERSION:2.0');
		expect(result).toContain('PRODID:-//Celebra-me//Invitation Calendar//ES');
		expect(result).toContain('METHOD:PUBLISH');
		expect(result).toContain('BEGIN:VEVENT');
		expect(result).toContain('END:VEVENT');
		expect(result).toContain('END:VCALENDAR');
	});

	it('includes a UID', () => {
		const result = generateIcsString(makeInput());
		expect(result).toContain('UID:');
		expect(result).toContain('@celebra-me.com');
	});

	it('includes a valid UTC DTSTAMP without duplicate Z', () => {
		const result = generateIcsString(makeInput());
		const dtstampLine = result.split('\r\n').find((line) => line.startsWith('DTSTAMP:'));
		expect(dtstampLine).toBeDefined();
		expect(dtstampLine).toMatch(/^DTSTAMP:\d{8}T\d{6}Z$/);
		expect(dtstampLine).not.toMatch(/ZZ$/);
	});

	it('formats DTSTART in UTC correctly', () => {
		const result = generateIcsString(makeInput());
		expect(result).toContain('DTSTART:20261212T180000Z');
	});

	it('includes SUMMARY with title containing &', () => {
		const result = generateIcsString(makeInput({ title: 'Boda de Ana & Carlos' }));
		expect(result).toContain('SUMMARY:Boda de Ana & Carlos');
	});

	it('escapes special characters in title', () => {
		const result = generateIcsString(makeInput({ title: 'Test; Comma, Back\\slash\nNewline' }));
		expect(result).toContain('SUMMARY:Test\\; Comma\\, Back\\\\slash\\nNewline');
	});

	it('includes DTEND when endsAt is provided', () => {
		const result = generateIcsString(makeInput({ endsAt: '2026-12-12T22:00:00.000Z' }));
		expect(result).toContain('DTEND:20261212T220000Z');
	});

	it('omits DTEND when endsAt is not provided', () => {
		const result = generateIcsString(makeInput({ endsAt: undefined }));
		expect(result).not.toContain('DTEND:');
	});

	it('includes DESCRIPTION when provided', () => {
		const result = generateIcsString(makeInput({ description: '¡Te esperamos!' }));
		expect(result).toContain('DESCRIPTION:¡Te esperamos!');
	});

	it('omits LOCATION when location data is absent', () => {
		const result = generateIcsString(makeInput({ location: undefined }));
		expect(result).not.toContain('LOCATION:');
	});

	it('includes LOCATION with venueName and address', () => {
		const result = generateIcsString(
			makeInput({
				location: {
					venueName: 'Salón García',
					address: 'Victoriano Huerta 51, Col. San Francisco, Uruapan',
				},
			}),
		);
		expect(unfold(result)).toContain(
			'LOCATION:Salón García\\, Victoriano Huerta 51\\, Col. San Francisco\\, Uruapan',
		);
	});

	it('includes LOCATION with mapsUrl when present', () => {
		const result = generateIcsString(
			makeInput({
				location: {
					venueName: 'Salón García',
					mapsUrl: 'https://maps.example.com',
				},
			}),
		);
		expect(result).toContain('LOCATION:Salón García\\, https://maps.example.com');
	});

	it('emits X-WR-TIMEZONE at VCALENDAR level and never nests VTIMEZONE inside VEVENT', () => {
		const result = generateIcsString(makeInput({ timezone: 'America/Mexico_City' }));
		const lines = result.split('\r\n');
		const calBegin = lines.indexOf('BEGIN:VCALENDAR');
		const eventBegin = lines.indexOf('BEGIN:VEVENT');
		const tzLineIndex = lines.indexOf('X-WR-TIMEZONE:America/Mexico_City');

		expect(result).not.toContain('BEGIN:VTIMEZONE');
		expect(result).not.toContain('END:VTIMEZONE');
		expect(tzLineIndex).toBeGreaterThan(calBegin);
		expect(tzLineIndex).toBeLessThan(eventBegin);
	});

	it('omits X-WR-TIMEZONE and VTIMEZONE when timezone is not provided', () => {
		const result = generateIcsString(makeInput({ timezone: undefined }));
		expect(result).not.toContain('X-WR-TIMEZONE:');
		expect(result).not.toContain('BEGIN:VTIMEZONE');
	});

	it('produces a valid RFC 5545 structure across the entire file', () => {
		const result = generateIcsString(
			makeInput({
				title: 'Boda de Ana & Carlos',
				startsAt: '2026-12-12T18:00:00.000Z',
				endsAt: '2026-12-12T22:00:00.000Z',
				timezone: 'America/Mexico_City',
				description: 'Ceremonia y recepción.\n¡Te esperamos!',
				location: {
					venueName: 'Hacienda San Gabriel',
					address: 'Av. Reforma 123, Morelia',
					mapsUrl: 'https://maps.example.com/place',
				},
			}),
		);

		const unfoldedLines = unfold(result).split('\r\n');
		expect(unfoldedLines[0]).toBe('BEGIN:VCALENDAR');
		expect(unfoldedLines[unfoldedLines.length - 1]).toBe('END:VCALENDAR');

		const stack: string[] = [];
		const calendarProps: string[] = [];
		const eventProps: string[] = [];

		for (const line of unfoldedLines) {
			if (line.startsWith('BEGIN:')) {
				const component = line.slice('BEGIN:'.length);
				if (stack.length > 0) {
					expect(stack[stack.length - 1]).toBe('VCALENDAR');
					expect(component).toBe('VEVENT');
				}
				stack.push(component);
				continue;
			}
			if (line.startsWith('END:')) {
				const component = line.slice('END:'.length);
				expect(stack.pop()).toBe(component);
				continue;
			}

			const current = stack[stack.length - 1];
			if (current === 'VCALENDAR') {
				calendarProps.push(line);
			} else if (current === 'VEVENT') {
				eventProps.push(line);
			} else {
				throw new Error(`Unexpected component context: ${String(current)}`);
			}
		}

		expect(stack).toEqual([]);
		expect(calendarProps).toEqual([
			'VERSION:2.0',
			'PRODID:-//Celebra-me//Invitation Calendar//ES',
			'METHOD:PUBLISH',
			'X-WR-TIMEZONE:America/Mexico_City',
		]);

		expect(eventProps.find((l) => l.startsWith('UID:'))).toMatch(
			/^UID:\d{8}T\d{6}Z-[a-z0-9]+@celebra-me\.com$/,
		);
		expect(eventProps.find((l) => l.startsWith('DTSTAMP:'))).toMatch(/^DTSTAMP:\d{8}T\d{6}Z$/);
		expect(eventProps).toContain('DTSTART:20261212T180000Z');
		expect(eventProps).toContain('DTEND:20261212T220000Z');
		expect(eventProps).toContain('SUMMARY:Boda de Ana & Carlos');
		expect(eventProps).toContain('DESCRIPTION:Ceremonia y recepción.\\n¡Te esperamos!');
		expect(eventProps).toContain(
			'LOCATION:Hacienda San Gabriel\\, Av. Reforma 123\\, Morelia\\, https://maps.example.com/place',
		);
	});

	it.each([
		['ASCII', 'A'.repeat(200)],
		['accented', 'ñ'.repeat(200)],
		['emoji', `A${'🎉'.repeat(80)}`],
	])('folds %s text at 75 octets without losing characters', (_label, title) => {
		const result = generateIcsString(makeInput({ title }));
		for (const line of result.split('\r\n')) {
			expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
		}
		expect(() => encodeURIComponent(result)).not.toThrow();
		expect(unfold(result)).toContain(`SUMMARY:${title}`);
	});

	it('succeeds with minimal input (only title and startsAt)', () => {
		const input: CalendarEventInput = {
			title: 'Minimal',
			startsAt: '2026-06-01T12:00:00.000Z',
		};
		const result = generateIcsString(input);
		expect(result).toContain('SUMMARY:Minimal');
		expect(result).toContain('DTSTART:20260601T120000Z');
	});
});
