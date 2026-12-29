import type { CalendarEventInput } from '@/lib/calendar/types';

function escapeIcsText(value: string): string {
	return value
		.replace(/\\/g, '\\\\')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,')
		.replace(/\r?\n/g, '\\n');
}

function formatIcsDate(isoString: string): string {
	return isoString.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

const MAX_LINE_OCTETS = 75;

/** Folds by UTF-8 octets (RFC 5545 §3.1) and never splits a character. */
function foldLine(line: string): string {
	const encoder = new TextEncoder();
	let folded = '';
	let octets = 0;
	for (const character of line) {
		const size = encoder.encode(character).length;
		if (octets + size > MAX_LINE_OCTETS) {
			folded += '\r\n ';
			octets = 1;
		}
		folded += character;
		octets += size;
	}
	return folded;
}

export function generateIcsString(input: CalendarEventInput): string {
	const now = formatIcsDate(new Date().toISOString());

	const lines: string[] = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Celebra-me//Invitation Calendar//ES',
		'METHOD:PUBLISH',
	];

	if (input.timezone) {
		lines.push(`X-WR-TIMEZONE:${escapeIcsText(input.timezone)}`);
	}

	lines.push(
		'BEGIN:VEVENT',
		`UID:${now}-${Math.random().toString(36).slice(2, 10)}@celebra-me.com`,
		`DTSTAMP:${now}`,
		`DTSTART:${formatIcsDate(input.startsAt)}`,
		`SUMMARY:${escapeIcsText(input.title)}`,
	);

	if (input.endsAt) {
		lines.push(`DTEND:${formatIcsDate(input.endsAt)}`);
	}

	if (input.description) {
		lines.push(`DESCRIPTION:${escapeIcsText(input.description)}`);
	}

	if (input.location) {
		const parts: string[] = [];
		if (input.location.venueName) parts.push(input.location.venueName);
		if (input.location.address) parts.push(input.location.address);
		if (input.location.mapsUrl) parts.push(input.location.mapsUrl);

		if (parts.length > 0) {
			lines.push(`LOCATION:${escapeIcsText(parts.join(', '))}`);
		}
	}

	lines.push('END:VEVENT');
	lines.push('END:VCALENDAR');

	return lines.map(foldLine).join('\r\n');
}
