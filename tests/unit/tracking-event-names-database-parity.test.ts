import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TRACKING_EVENT_NAMES } from '@/lib/tracking/event-names';

const migrationsDir = resolve(process.cwd(), 'supabase/migrations');

/** Event names of the last migration that defines tracking_events_event_name_check. */
function databaseEventNames(): string[] {
	const check =
		/add constraint tracking_events_event_name_check\s+check \(event_name in \(([^)]*)\)\)/gi;
	const lists = readdirSync(migrationsDir)
		.filter((name) => name.endsWith('.sql'))
		.sort()
		.flatMap((name) => [...readFileSync(resolve(migrationsDir, name), 'utf8').matchAll(check)]);
	return [...(lists.at(-1)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((match) => match[1]);
}

it('accepts in the database exactly the event names the application can store', () => {
	expect(databaseEventNames().sort()).toEqual([...TRACKING_EVENT_NAMES].sort());
});
