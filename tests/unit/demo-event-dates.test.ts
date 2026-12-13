import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DEMOS_DIR = join(process.cwd(), 'src/invitations/demos');

interface DemoDateContent {
	eventTiming: { localDateTime: string; startsAtUtc: string };
	hero: { date: string };
}

const demos = readdirSync(DEMOS_DIR, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => ({
		slug: entry.name,
		content: JSON.parse(
			readFileSync(join(DEMOS_DIR, entry.name, 'content.json'), 'utf8'),
		) as DemoDateContent,
	}));

describe('demo event dates', () => {
	it.each(demos)('$slug is dated in the future so its countdown still runs', ({ content }) => {
		expect(new Date(content.eventTiming.startsAtUtc).getTime()).toBeGreaterThan(Date.now());
	});

	it.each(demos)('$slug shows the same day on the cover as in its timing', ({ content }) => {
		expect(content.hero.date.slice(0, 10)).toBe(content.eventTiming.localDateTime.slice(0, 10));
	});
});
