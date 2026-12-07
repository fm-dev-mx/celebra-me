import { DISPOSABLE_TEST, resolveDbUrl } from '../../scripts/db/db-target-config.ts';
import { runCommand } from '../../scripts/db/db-workflow-lib.ts';
import { runReset, type ResetDeps } from '../../scripts/qa/prueba-celebra-reset.ts';
import { hashDoorToken } from '../../src/lib/door/door-token.ts';

/**
 * QA event reset against the disposable database: seed, dirty, reset, assert the seed state and
 * that another event is untouched. Executed only by the RSVP DB contract harness
 * (`pnpm test:db:rsvp-contracts`), which sets CELEBRA_RSVP_DB_CONTRACTS=1.
 */
const dbUrl = resolveDbUrl('disposable-test');
const harnessEnabled = process.env.CELEBRA_RSVP_DB_CONTRACTS === '1';

const OWNER_ID = 'e1000000-0000-4000-8000-000000000001';
const QA_INVITATION_ID = 'e2000000-0000-4000-8000-000000000001';
const QA_EVENT_ID = 'e3000000-0000-4000-8000-000000000001';
const OTHER_INVITATION_ID = 'e2000000-0000-4000-8000-000000000002';
const OTHER_EVENT_ID = 'e3000000-0000-4000-8000-000000000002';
const OTHER_GUEST_ID = 'e4000000-0000-4000-8000-000000000001';

describe('prueba-celebra QA reset (disposable DB)', () => {
	if (!harnessEnabled) {
		it('must run through the disposable RSVP DB contract harness', () => {
			throw new Error(
				'QA reset DB contracts require CELEBRA_RSVP_DB_CONTRACTS=1 ' +
					`(pnpm test:db:rsvp-contracts). Expected disposable database on port ${DISPOSABLE_TEST.dbPort}.`,
			);
		});
		return;
	}

	function runSql(sql: string): { stdout: string; stderr: string; status: number } {
		const res = runCommand(
			'psql',
			[
				'--set',
				'ON_ERROR_STOP=1',
				'--tuples-only',
				'--no-align',
				'--dbname',
				dbUrl,
				'--command',
				sql,
			],
			{ redact: [dbUrl], throwOnError: false },
		);
		return { stdout: res.stdout, stderr: res.stderr, status: res.status ?? 1 };
	}

	function scalar(sql: string): string {
		const res = runSql(sql);
		expect(res.stderr).toBe('');
		expect(res.status).toBe(0);
		return res.stdout.trim();
	}

	const eventOf = (slug: string) => `(select id from public.events where slug = '${slug}')`;
	const envWrites: Record<string, string>[] = [];
	const deps: ResetDeps = {
		env: {},
		isInteractive: false,
		readLine: async () => '',
		log: () => undefined,
		resolveDbUrl: () => dbUrl,
		runSql: (_url, sql) => {
			const res = runSql(sql);
			return { status: res.status, stdout: res.stdout, stderr: res.stderr };
		},
		spawnProdApply: () => {
			throw new Error('production patches must not run in the DB test');
		},
		writeEnvFile: (entries) => {
			envWrites.push(entries);
		},
	};

	async function resetQa(): Promise<void> {
		await runReset(['--target', 'disposable-test', '--apply'], deps);
	}

	function qaGuests(): string {
		return scalar(
			`select string_agg(full_name || ':' || max_allowed_attendees || ':' || attendance_status || ':' || attendee_count || ':' || checked_in_count || ':' || is_test, ',' order by full_name) from public.guest_invitations where event_id = ${eventOf('prueba-celebra')} and deleted_at is null;`,
		);
	}

	beforeAll(() => {
		const seed = runSql(`
			insert into auth.users (id, aud, role, email, created_at, updated_at)
			values ('${OWNER_ID}', 'authenticated', 'authenticated', 'qa-reset-owner@example.test', now(), now())
			on conflict (id) do nothing;
			insert into public.invitations (id, slug, title, event_type, theme_id, status)
			values ('${QA_INVITATION_ID}', 'prueba-celebra', 'Prueba Celebra', 'xv', 'test-theme', 'published'),
			       ('${OTHER_INVITATION_ID}', 'otro-evento-qa-reset', 'Otro evento', 'xv', 'test-theme', 'published')
			on conflict (id) do nothing;
			insert into public.events (id, owner_user_id, slug, event_type, title, status, invitation_project_id)
			values ('${QA_EVENT_ID}', '${OWNER_ID}', 'prueba-celebra', 'xv', 'Prueba Celebra', 'published', '${QA_INVITATION_ID}'),
			       ('${OTHER_EVENT_ID}', '${OWNER_ID}', 'otro-evento-qa-reset', 'xv', 'Otro evento', 'published', '${OTHER_INVITATION_ID}')
			on conflict (id) do nothing;
			insert into public.guest_invitations (id, event_id, full_name, max_allowed_attendees, attendance_status, attendee_count, checked_in_count)
			values ('${OTHER_GUEST_ID}', '${OTHER_EVENT_ID}', 'Invitado ajeno', 2, 'confirmed', 2, 1)
			on conflict (id) do nothing;
			insert into public.guest_check_ins (event_id, guest_invitation_id, people)
			select '${OTHER_EVENT_ID}', '${OTHER_GUEST_ID}', 1
			where not exists (select 1 from public.guest_check_ins where guest_invitation_id = '${OTHER_GUEST_ID}');
			update public.invitation_access_controls set payment_status = 'paid', public_access = 'disabled' where invitation_id = '${OTHER_INVITATION_ID}';
			update public.events set door_access_token_hash = '${'b'.repeat(64)}' where id = '${OTHER_EVENT_ID}';
		`);
		expect(seed.stderr).toBe('');
		expect(seed.status).toBe(0);
	});

	it('seeds the four guests, door check-in, memory space and a stored door token', async () => {
		await resetQa();

		expect(qaGuests()).toBe(
			[
				'QA 1 lugar:1:pending:0:0:true',
				'QA 4 lugares:4:pending:0:0:true',
				'QA Sin confirmar:3:pending:0:0:true',
				'QA Ya en puerta:2:confirmed:2:2:true',
			].join(','),
		);
		expect(
			scalar(
				`select count(*) from public.guest_check_ins where event_id = ${eventOf('prueba-celebra')};`,
			),
		).toBe('1');
		expect(
			scalar(
				`select max_event_objects || ':' || max_session_files || ':' || enabled from public.event_memory_settings where event_id = ${eventOf('prueba-celebra')};`,
			),
		).toBe('3000:30:true');
		const written = envWrites.at(-1)!;
		const storedHash = scalar(
			`select door_access_token_hash from public.events where slug = 'prueba-celebra';`,
		);
		expect(storedHash).toBe(await hashDoorToken(written.PLAYWRIGHT_QA_DOOR_TOKEN!));
		expect(
			scalar(
				`select invite_id from public.guest_invitations where event_id = ${eventOf('prueba-celebra')} and full_name = 'QA 4 lugares';`,
			),
		).toBe(written.PLAYWRIGHT_QA_GUEST_INVITE_ID);
	});

	it('returns dirtied QA data to the seed state, keeps guest ids and leaves another event untouched', async () => {
		const qa = eventOf('prueba-celebra');
		const inviteBefore = scalar(
			`select invite_id from public.guest_invitations where event_id = ${qa} and full_name = 'QA 4 lugares';`,
		);
		const dirty = runSql(`
			update public.guest_invitations
			   set attendance_status = 'confirmed', attendee_count = 3, checked_in_count = 3,
			       first_checked_in_at = now(), last_checked_in_at = now(), responded_at = now(),
			       guest_comment = 'dirty', open_count = 7
			 where event_id = ${qa} and full_name = 'QA 4 lugares';
			insert into public.guest_check_ins (event_id, guest_invitation_id, people)
			select ${qa}, id, 3 from public.guest_invitations where event_id = ${qa} and full_name = 'QA 4 lugares';
			insert into public.guest_invitations (event_id, full_name, max_allowed_attendees)
			values (${qa}, 'Invitado extra', 2);
			update public.invitation_access_controls
			   set payment_status = 'paid', public_access = 'disabled'
			 where invitation_id = (select invitation_project_id from public.events where slug = 'prueba-celebra');
			insert into public.event_memory_sessions (id, event_id, token_hash, recovery_code_hash, display_name, guest_alias, expires_at)
			values ('e5000000-0000-4000-8000-000000000001', ${qa}, 'qa-token-hash', 'qa-recovery-hash', 'QA', 'invitado-qa000001', now() + interval '30 days');
			insert into public.event_memory_items (id, event_id, session_id, object_key, mime_type, size_bytes, status)
			values ('e6000000-0000-4000-8000-000000000001', ${qa}, 'e5000000-0000-4000-8000-000000000001', 'events/qa/reset-test.jpg', 'image/jpeg', 1024, 'accepted');
		`);
		expect(dirty.stderr).toBe('');
		expect(dirty.status).toBe(0);
		expect(
			Number(
				scalar(
					`select count(*) from public.guest_invitation_audit where guest_invitation_id in (select id from public.guest_invitations where event_id = ${qa});`,
				),
			),
		).toBeGreaterThan(0);

		const otherBefore = scalar(`
			select (select count(*) from public.guest_check_ins where event_id = '${OTHER_EVENT_ID}')
			    || ':' || (select count(*) from public.guest_invitation_audit where guest_invitation_id = '${OTHER_GUEST_ID}')
			    || ':' || (select payment_status || public_access from public.invitation_access_controls where invitation_id = '${OTHER_INVITATION_ID}')
			    || ':' || (select checked_in_count || attendance_status from public.guest_invitations where id = '${OTHER_GUEST_ID}')
			    || ':' || (select door_access_token_hash from public.events where id = '${OTHER_EVENT_ID}');
		`);

		await resetQa();

		expect(qaGuests()).toBe(
			[
				'QA 1 lugar:1:pending:0:0:true',
				'QA 4 lugares:4:pending:0:0:true',
				'QA Sin confirmar:3:pending:0:0:true',
				'QA Ya en puerta:2:confirmed:2:2:true',
			].join(','),
		);
		expect(
			scalar(
				`select invite_id from public.guest_invitations where event_id = ${qa} and full_name = 'QA 4 lugares';`,
			),
		).toBe(inviteBefore);
		expect(envWrites.at(-1)!.PLAYWRIGHT_QA_GUEST_INVITE_ID).toBe(inviteBefore);
		expect(
			scalar(
				`select count(*) from public.guest_invitations where event_id = ${qa} and full_name = 'Invitado extra' and deleted_at is null;`,
			),
		).toBe('0');
		expect(scalar(`select count(*) from public.guest_check_ins where event_id = ${qa};`)).toBe(
			'1',
		);
		expect(
			scalar(
				`select count(*) from public.guest_invitation_audit where guest_invitation_id in (select id from public.guest_invitations where event_id = ${qa});`,
			),
		).toBe('0');
		expect(
			scalar(
				`select payment_status || ':' || public_access from public.invitation_access_controls where invitation_id = (select invitation_project_id from public.events where slug = 'prueba-celebra');`,
			),
		).toBe('unpaid:enabled');
		expect(
			scalar(`select count(*) from public.event_memory_items where event_id = ${qa};`),
		).toBe('0');
		expect(
			scalar(`select count(*) from public.event_memory_sessions where event_id = ${qa};`),
		).toBe('0');

		const otherAfter = scalar(`
			select (select count(*) from public.guest_check_ins where event_id = '${OTHER_EVENT_ID}')
			    || ':' || (select count(*) from public.guest_invitation_audit where guest_invitation_id = '${OTHER_GUEST_ID}')
			    || ':' || (select payment_status || public_access from public.invitation_access_controls where invitation_id = '${OTHER_INVITATION_ID}')
			    || ':' || (select checked_in_count || attendance_status from public.guest_invitations where id = '${OTHER_GUEST_ID}')
			    || ':' || (select door_access_token_hash from public.events where id = '${OTHER_EVENT_ID}');
		`);
		expect(otherAfter).toBe(otherBefore);
		expect(otherAfter.startsWith('1:1:paiddisabled:1confirmed:')).toBe(true);
	});

	it('a second reset changes nothing but the door token', async () => {
		const before = qaGuests();
		await resetQa();
		await resetQa();
		expect(qaGuests()).toBe(before);
		expect(
			scalar(
				`select count(*) from public.guest_invitations where event_id = ${eventOf('prueba-celebra')} and full_name like 'QA %' and deleted_at is null;`,
			),
		).toBe('4');
	});
});
