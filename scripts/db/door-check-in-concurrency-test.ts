/**
 * Races door_void_check_in against door_check_in on one pass, on disposable-test only.
 *
 * Each round starts with the pass full (one entry of 2 on a pass of 2) and runs a void of that
 * entry and a new scan of 2 at the same time, one of them holding its transaction open so the
 * other has to wait on the guest row lock. Whatever order wins, the pass count must equal the
 * people of its active entries and never pass the cap. Two voids of one entry must void it once.
 */
import { randomUUID } from 'node:crypto';
import { DISPOSABLE_DB_URL } from './db-target-config.ts';
import { runPsql as psql, runPsqlAsync } from './db-workflow-lib.ts';

/** Seed event from supabase/test/seed-test-data.sql. */
const SEED_EVENT_ID = 'e0000000-0000-0000-0000-000000000002';
const PASS_SIZE = 2;
const ROUNDS = 12;
const HOLD_SECONDS = 1;
/** Long enough for the first psql to connect and lock, well inside HOLD_SECONDS. */
const START_GAP_MS = 400;

function startLater<T>(run: () => Promise<T>, delayMs: number): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		setTimeout(() => run().then(resolve, reject), delayMs);
	});
}

const PSQL_OPTIONS = { asCommand: true, throwOnError: false } as const;

function runPsql(sql: string): string {
	const result = psql(sql, DISPOSABLE_DB_URL, PSQL_OPTIONS);
	if (result.status !== 0) throw new Error(result.stderr || result.stdout);
	// The first line is the value; a write with `returning` prints its command tag after it.
	return result.stdout.trim().split('\n')[0]?.trim() ?? '';
}

/** Runs the SQL in one implicit transaction; `hold` keeps it open (and its locks) a moment. */
async function runRacer(sql: string, hold: boolean): Promise<string> {
	const command = hold ? `${sql} select pg_catalog.pg_sleep(${HOLD_SECONDS});` : sql;
	const result = await runPsqlAsync(command, DISPOSABLE_DB_URL, PSQL_OPTIONS);
	if (result.status !== 0) throw new Error(result.stderr || result.stdout);
	return result.stdout.trim().split('\n')[0] ?? '';
}

function checkInSql(inviteId: string): string {
	return `select public.door_check_in('${SEED_EVENT_ID}', '${inviteId}', ${PASS_SIZE}) ->> 'status';`;
}

function voidSql(checkInId: string): string {
	return `select public.door_void_check_in('${SEED_EVENT_ID}', '${checkInId}') ->> 'status';`;
}

function fillPass(inviteId: string): string {
	return runPsql(
		`select public.door_check_in('${SEED_EVENT_ID}', '${inviteId}', ${PASS_SIZE}) ->> 'checkInId';`,
	);
}

function activeEntryId(guestId: string): string {
	return runPsql(
		`select id from public.guest_check_ins where guest_invitation_id = '${guestId}' and voided_at is null order by created_at desc limit 1;`,
	);
}

function assertConsistent(guestId: string, round: number): number {
	const [count, active] = runPsql(
		`select gi.checked_in_count || '|' || coalesce((select sum(people) from public.guest_check_ins where guest_invitation_id = gi.id and voided_at is null), 0)
		   from public.guest_invitations gi where gi.id = '${guestId}';`,
	)
		.split('|')
		.map(Number);
	if (count !== active || count > PASS_SIZE || count < 0) {
		throw new Error(
			`Round ${round}: pass count ${count} does not match ${active} active people.`,
		);
	}
	return count;
}

async function main(): Promise<void> {
	const inviteId = randomUUID();
	const guestId = runPsql(
		`insert into public.guest_invitations (event_id, invite_id, full_name, max_allowed_attendees)
		 values ('${SEED_EVENT_ID}', '${inviteId}', 'Carrera de puerta', ${PASS_SIZE}) returning id;`,
	);
	const outcomes: Record<string, number> = {};
	try {
		fillPass(inviteId);
		for (let round = 1; round <= ROUNDS; round += 1) {
			if (assertConsistent(guestId, round) === 0) fillPass(inviteId);
			const entryId = activeEntryId(guestId);
			const voidHolds = round % 2 === 1;
			// The racer that holds starts first; the other starts while it still holds the lock.
			const [voided, scanned] = await Promise.all([
				startLater(
					() => runRacer(voidSql(entryId), voidHolds),
					voidHolds ? 0 : START_GAP_MS,
				),
				startLater(
					() => runRacer(checkInSql(inviteId), !voidHolds),
					voidHolds ? START_GAP_MS : 0,
				),
			]);
			if (voided !== 'ok') throw new Error(`Round ${round}: void returned ${voided}.`);
			const key = `${voidHolds ? 'void_first' : 'scan_first'}:${scanned}`;
			outcomes[key] = (outcomes[key] ?? 0) + 1;
			assertConsistent(guestId, round);
		}

		if (assertConsistent(guestId, ROUNDS + 1) === 0) fillPass(inviteId);
		const entryId = activeEntryId(guestId);
		const doubleVoid = await Promise.all([
			runRacer(voidSql(entryId), true),
			runRacer(voidSql(entryId), false),
		]);
		if (doubleVoid.filter((status) => status === 'ok').length !== 1) {
			throw new Error(`Two voids of one entry returned ${doubleVoid.join(', ')}.`);
		}
		assertConsistent(guestId, ROUNDS + 2);

		console.info(
			JSON.stringify({
				status: 'passed',
				coverage: ['void_scan_race', 'double_void_race'],
				outcomes,
				doubleVoid,
			}),
		);
	} finally {
		runPsql(`delete from public.guest_invitations where id = '${guestId}';`);
	}
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(1);
});
