/**
 * prueba-celebra-reset-plan.ts: pure plan builder for the QA event reset.
 *
 * Builds, without touching any database, the ordered DML that returns the one QA event
 * (`PRUEBA_CELEBRA`) to its seed state. Every statement is scoped by the event slug, so another
 * event can never be matched. Statements are grouped by verb because Production patches allow one
 * verb per file; the groups run in the order update, delete, insert:
 *
 *  1. update: seed guests back to their seed values, extra guests soft-deleted, access control
 *     'unpaid' + 'enabled', memory space enabled with the extended quota (and the door token hash
 *     on non-Production targets). These fire the guest audit trigger, so the audit is cleared next.
 *  2. delete: door check-ins, RSVP records and logs, guest audit, engagement events, memory items,
 *     sessions and audit.
 *  3. insert (guarded by `where not exists`, so repeated runs change nothing): missing seed
 *     guests (a soft-deleted seed guest is re-created, not revived), the door check-in of the checked-in guest, and the memory space when missing.
 *
 * Retos progress lives only on the guest's device (no database table), so it cannot be reset here.
 */

import { PRUEBA_CELEBRA } from '../../src/lib/invitation/qa-invitations.ts';
import { MEMORIES_LIMIT_PROFILES } from '../../src/lib/memories/contract/limits.ts';

export const QA_RESET_TARGETS = ['local', 'preview', 'production', 'disposable-test'] as const;
export type QaResetTarget = (typeof QA_RESET_TARGETS)[number];
export type QaResetMode = 'dry-run' | 'apply';
export type QaResetVerb = 'update' | 'delete' | 'insert';

export const QA_RESET_OPERATION = 'qa-reset';
export const QA_DOOR_TOKEN_ENV_KEY = 'PLAYWRIGHT_QA_DOOR_TOKEN';
export const QA_GUEST_INVITE_ID_ENV_KEY = 'PLAYWRIGHT_QA_GUEST_INVITE_ID';

export interface QaSeedGuest {
	readonly key: string;
	readonly fullName: string;
	readonly seats: number;
	readonly confirmed: boolean;
	readonly checkedIn: number;
}

/** Seed guests, identified inside the event by exact name. The four-seat guest feeds the pass QR canary. */
export const QA_SEED_GUESTS: readonly QaSeedGuest[] = [
	{ key: 'one-seat', fullName: 'QA 1 lugar', seats: 1, confirmed: false, checkedIn: 0 },
	{ key: 'four-seats', fullName: 'QA 4 lugares', seats: 4, confirmed: false, checkedIn: 0 },
	{ key: 'checked-in', fullName: 'QA Ya en puerta', seats: 2, confirmed: true, checkedIn: 2 },
	{ key: 'unconfirmed', fullName: 'QA Sin confirmar', seats: 3, confirmed: false, checkedIn: 0 },
];
export const QA_PASS_GUEST = QA_SEED_GUESTS[1]!;
export const QA_CHECKED_IN_GUEST = QA_SEED_GUESTS[2]!;

export interface QaResetStatement {
	readonly id: string;
	readonly verb: QaResetVerb;
	readonly table: string;
	readonly sql: string;
}

export interface QaResetPlan {
	readonly slug: string;
	readonly target: QaResetTarget;
	readonly mode: QaResetMode;
	readonly statements: readonly QaResetStatement[];
	/** `rotate`: a fresh door token hash is written; `untouched`: left as is (Production dashboard step). */
	readonly doorToken: 'rotate' | 'untouched';
	readonly notes: readonly string[];
}

export interface ParsedResetArgs {
	readonly target: QaResetTarget;
	readonly mode: QaResetMode;
	readonly slug: string;
}

export class QaResetUsageError extends Error {
	constructor(message: string) {
		super(`QA_RESET_USAGE: ${message}`);
		this.name = 'QaResetUsageError';
	}
}

export function assertQaResetSlug(slug: string | undefined): string {
	if (slug !== PRUEBA_CELEBRA.slug) {
		throw new QaResetUsageError(
			`this command only resets "${PRUEBA_CELEBRA.slug}"; refusing slug "${String(slug)}".`,
		);
	}
	return slug;
}

function argValue(args: readonly string[], flag: string): string | undefined {
	const index = args.indexOf(flag);
	if (index === -1) return undefined;
	const value = args[index + 1];
	return value === undefined || value.startsWith('--') ? undefined : value;
}

export function parseResetArgs(argv: readonly string[]): ParsedResetArgs {
	const args = argv.filter((arg) => arg !== '--');
	const dryRun = args.includes('--dry-run');
	const apply = args.includes('--apply');
	if (dryRun === apply) {
		throw new QaResetUsageError('pass exactly one of --dry-run or --apply.');
	}
	const target = argValue(args, '--target');
	if (!target || !(QA_RESET_TARGETS as readonly string[]).includes(target)) {
		throw new QaResetUsageError(`--target must be one of ${QA_RESET_TARGETS.join(', ')}.`);
	}
	const slugFlag = args.includes('--slug') ? argValue(args, '--slug') : PRUEBA_CELEBRA.slug;
	return {
		target: target as QaResetTarget,
		mode: apply ? 'apply' : 'dry-run',
		slug: assertQaResetSlug(slugFlag),
	};
}

function lit(value: string): string {
	return `'${value.replaceAll("'", "''")}'`;
}

function eventIdExpr(slug: string): string {
	return `(select e.id from public.events e where e.slug = ${lit(slug)} and e.deleted_at is null)`;
}

function guestIdsExpr(slug: string): string {
	return `(select g.id from public.guest_invitations g where g.event_id = ${eventIdExpr(slug)})`;
}

function seedNames(): string {
	return QA_SEED_GUESTS.map((guest) => lit(guest.fullName)).join(', ');
}

function guestUpdate(slug: string, guest: QaSeedGuest): QaResetStatement {
	const status = guest.confirmed ? 'confirmed' : 'pending';
	const attendees = guest.confirmed ? guest.seats : 0;
	const respondedAt = guest.confirmed ? 'now()' : 'null';
	const checkedInAt = guest.checkedIn > 0 ? 'now()' : 'null';
	return {
		id: `update-guest-${guest.key}`,
		verb: 'update',
		table: 'public.guest_invitations',
		sql: [
			'update public.guest_invitations',
			`set max_allowed_attendees = ${guest.seats}, attendance_status = ${lit(status)}, attendee_count = ${attendees},`,
			`max_allowed_children = 0, children_count = 0, guest_comment = '', delivery_status = 'generated',`,
			`last_response_source = 'link', responded_at = ${respondedAt}, first_viewed_at = null, last_viewed_at = null,`,
			'first_shared_at = null, last_reminder_sent_at = null, last_memories_reminder_sent_at = null,',
			'is_viewed = false, view_percentage = 0, open_count = 0, first_opened_at = null, last_opened_at = null,',
			'last_previewed_at = null, max_progress_milestone = 0, rsvp_form_viewed_at = null, rsvp_form_started_at = null,',
			`is_test = true, checked_in_count = ${guest.checkedIn},`,
			`first_checked_in_at = ${checkedInAt}, last_checked_in_at = ${checkedInAt}`,
			`where event_id = ${eventIdExpr(slug)} and full_name = ${lit(guest.fullName)} and deleted_at is null;`,
		].join('\n'),
	};
}

/** SQL condition (alias `g`) true while a seed guest row differs from what `guestUpdate` writes. */
function guestDrift(guest: QaSeedGuest): string {
	const status = guest.confirmed ? 'confirmed' : 'pending';
	const attendees = guest.confirmed ? guest.seats : 0;
	const values: [string, string][] = [
		['max_allowed_attendees', String(guest.seats)],
		['attendance_status', lit(status)],
		['attendee_count', String(attendees)],
		['max_allowed_children', '0'],
		['children_count', '0'],
		['guest_comment', "''"],
		['delivery_status', "'generated'"],
		['last_response_source', "'link'"],
		['is_viewed', 'false'],
		['view_percentage', '0'],
		['open_count', '0'],
		['max_progress_milestone', '0'],
		['is_test', 'true'],
		['checked_in_count', String(guest.checkedIn)],
	];
	const nulls = [
		'first_viewed_at',
		'last_viewed_at',
		'first_shared_at',
		'last_reminder_sent_at',
		'last_memories_reminder_sent_at',
		'first_opened_at',
		'last_opened_at',
		'last_previewed_at',
		'rsvp_form_viewed_at',
		'rsvp_form_started_at',
	];
	const stamped = guest.confirmed ? ['responded_at'] : [];
	(guest.checkedIn > 0 ? stamped : nulls).push('first_checked_in_at', 'last_checked_in_at');
	if (!guest.confirmed) nulls.push('responded_at');
	return [
		...values.map(([column, value]) => `g.${column} is distinct from ${value}`),
		...nulls.map((column) => `g.${column} is not null`),
		...stamped.map((column) => `g.${column} is null`),
	].join(' or ');
}

function guestInsert(slug: string, guest: QaSeedGuest): QaResetStatement {
	const status = guest.confirmed ? 'confirmed' : 'pending';
	const attendees = guest.confirmed ? guest.seats : 0;
	const checkedIn = guest.checkedIn > 0;
	return {
		id: `insert-guest-${guest.key}`,
		verb: 'insert',
		table: 'public.guest_invitations',
		sql: [
			'insert into public.guest_invitations',
			'(event_id, full_name, max_allowed_attendees, attendance_status, attendee_count, is_test, checked_in_count' +
				(checkedIn ? ', responded_at, first_checked_in_at, last_checked_in_at)' : ')'),
			`select e.id, ${lit(guest.fullName)}, ${guest.seats}, ${lit(status)}, ${attendees}, true, ${guest.checkedIn}` +
				(checkedIn ? ', now(), now(), now()' : ''),
			'from public.events e',
			`where e.slug = ${lit(slug)} and e.deleted_at is null`,
			`and not exists (select 1 from public.guest_invitations g where g.event_id = e.id and g.full_name = ${lit(guest.fullName)} and g.deleted_at is null);`,
		].join('\n'),
	};
}

/** Production patches never carry the door token: it stays a dashboard step. */
export function buildResetPlan(input: {
	slug: string;
	target: QaResetTarget;
	mode: QaResetMode;
	/** sha256 hex of the fresh door token; ignored for production. */
	doorTokenHash?: string;
}): QaResetPlan {
	const slug = assertQaResetSlug(input.slug);
	const production = input.target === 'production';
	const limits = MEMORIES_LIMIT_PROFILES.extended;
	const eventId = eventIdExpr(slug);
	const doorHash = !production && input.doorTokenHash ? input.doorTokenHash : null;
	if (doorHash !== null && !/^[0-9a-f]{64}$/.test(doorHash)) {
		throw new QaResetUsageError('door token hash must be a sha256 hex digest.');
	}

	const updates: QaResetStatement[] = [
		...QA_SEED_GUESTS.map((guest) => guestUpdate(slug, guest)),
		{
			id: 'update-guests-extra-soft-delete',
			verb: 'update',
			table: 'public.guest_invitations',
			sql: `update public.guest_invitations\nset deleted_at = now()\nwhere event_id = ${eventId} and deleted_at is null and full_name not in (${seedNames()});`,
		},
		{
			id: 'update-access-control',
			verb: 'update',
			table: 'public.invitation_access_controls',
			sql: `update public.invitation_access_controls\nset payment_status = 'unpaid', public_access = 'enabled', updated_at = now()\nwhere invitation_id = (select e.invitation_project_id from public.events e where e.slug = ${lit(slug)} and e.deleted_at is null);`,
		},
		{
			id: 'update-memory-space',
			verb: 'update',
			table: 'public.event_memory_settings',
			sql: [
				'update public.event_memory_settings',
				`set enabled = true, max_event_objects = ${limits.maxEventObjects}, max_event_bytes = ${limits.maxEventBytes},`,
				`max_session_files = ${limits.maxSessionFiles}, max_session_videos = ${limits.maxSessionVideos}, max_session_bytes = ${limits.maxSessionBytes},`,
				`upload_starts_at = case when upload_ends_at < now() + interval '30 days' then now() - interval '1 day' else upload_starts_at end,`,
				`upload_ends_at = case when upload_ends_at < now() + interval '30 days' then now() + interval '120 days' else upload_ends_at end,`,
				`retention_ends_at = case when upload_ends_at < now() + interval '30 days' then now() + interval '148 days' else retention_ends_at end,`,
				'updated_at = now()',
				`where event_id = ${eventId};`,
			].join('\n'),
		},
	];
	if (doorHash) {
		updates.push({
			id: 'update-door-token',
			verb: 'update',
			table: 'public.events',
			sql: `update public.events\nset door_access_token_hash = ${lit(doorHash)}, door_access_created_at = now()\nwhere slug = ${lit(slug)} and deleted_at is null;`,
		});
	}

	const deletes: QaResetStatement[] = [
		{
			id: 'delete-door-check-ins',
			verb: 'delete',
			table: 'public.guest_check_ins',
			sql: `delete from public.guest_check_ins where event_id = ${eventId};`,
		},
		{
			id: 'delete-guest-audit',
			verb: 'delete',
			table: 'public.guest_invitation_audit',
			sql: `delete from public.guest_invitation_audit where guest_invitation_id in ${guestIdsExpr(slug)};`,
		},
		{
			id: 'delete-engagement-events',
			verb: 'delete',
			table: 'public.guest_engagement_events',
			sql: `delete from public.guest_engagement_events where event_id = ${eventId};`,
		},
		{
			id: 'delete-memory-audit',
			verb: 'delete',
			table: 'public.event_memory_audit_events',
			sql: `delete from public.event_memory_audit_events where event_id = ${eventId};`,
		},
		{
			id: 'delete-memory-items',
			verb: 'delete',
			table: 'public.event_memory_items',
			sql: `delete from public.event_memory_items where event_id = ${eventId};`,
		},
		{
			id: 'delete-memory-sessions',
			verb: 'delete',
			table: 'public.event_memory_sessions',
			sql: `delete from public.event_memory_sessions where event_id = ${eventId};`,
		},
	];

	const inserts: QaResetStatement[] = [
		...QA_SEED_GUESTS.map((guest) => guestInsert(slug, guest)),
		{
			id: 'insert-door-check-in',
			verb: 'insert',
			table: 'public.guest_check_ins',
			sql: [
				'insert into public.guest_check_ins (event_id, guest_invitation_id, people)',
				`select g.event_id, g.id, ${QA_CHECKED_IN_GUEST.checkedIn}`,
				'from public.guest_invitations g',
				`where g.event_id = ${eventId} and g.full_name = ${lit(QA_CHECKED_IN_GUEST.fullName)} and g.deleted_at is null`,
				'and not exists (select 1 from public.guest_check_ins c where c.guest_invitation_id = g.id);',
			].join('\n'),
		},
		{
			id: 'insert-memory-space',
			verb: 'insert',
			table: 'public.event_memory_settings',
			sql: [
				'insert into public.event_memory_settings',
				'(event_id, public_slug, enabled, time_zone, upload_starts_at, upload_ends_at, retention_ends_at,',
				'max_event_objects, max_event_bytes, max_session_files, max_session_videos, max_session_bytes, entitlement)',
				`select e.id, e.slug, true, 'America/Mexico_City', now() - interval '1 day', now() + interval '120 days', now() + interval '148 days',`,
				`${limits.maxEventObjects}, ${limits.maxEventBytes}, ${limits.maxSessionFiles}, ${limits.maxSessionVideos}, ${limits.maxSessionBytes}, 'courtesy'`,
				'from public.events e',
				`where e.slug = ${lit(slug)} and e.deleted_at is null and e.status = 'published'`,
				'and not exists (select 1 from public.event_memory_settings s where s.event_id = e.id);',
			].join('\n'),
		},
	];

	const notes = [
		'Retos progress is stored only on the guest device (no database table): clear the browser storage of the QA device to reset it.',
		'Photos files in R2 are not deleted here; only their rows. The bucket lifecycle removes the objects.',
		production
			? 'Production door token is not touched: generate or rotate it from the host dashboard.'
			: 'A fresh door token is generated; its hash is stored and the raw value goes to .env.e2e.local.',
	];

	return {
		slug,
		target: input.target,
		mode: input.mode,
		statements: [...updates, ...deletes, ...inserts],
		doorToken: production ? 'untouched' : 'rotate',
		notes,
	};
}

export function planSql(plan: QaResetPlan, verbs?: readonly QaResetVerb[]): string {
	return plan.statements
		.filter((statement) => !verbs || verbs.includes(statement.verb))
		.map((statement) => statement.sql)
		.join('\n\n');
}

/** Replace or append `KEY=value` lines; every other line is returned untouched. */
export function upsertEnvKeys(content: string, entries: Readonly<Record<string, string>>): string {
	const lines = content.length > 0 ? content.split(/\r?\n/) : [];
	if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
	const pending = new Map(Object.entries(entries));
	const next = lines.map((line) => {
		const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)=/.exec(line);
		const key = match?.[1];
		if (key && pending.has(key)) {
			const replacement = `${key}=${pending.get(key)!}`;
			pending.delete(key);
			return replacement;
		}
		return line;
	});
	for (const [key, value] of pending) next.push(`${key}=${value}`);
	return `${next.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Production patches: one verb per file (the patch linter requires it).
// ---------------------------------------------------------------------------

export const QA_PRODUCTION_PATCHES = [
	{
		verb: 'update',
		file: 'scripts/manual/production-patches/20261207_prueba_celebra_qa_reset_1_update.sql',
	},
	{
		verb: 'delete',
		file: 'scripts/manual/production-patches/20261207_prueba_celebra_qa_reset_2_delete.sql',
	},
	{
		verb: 'insert',
		file: 'scripts/manual/production-patches/20261207_prueba_celebra_qa_reset_3_insert.sql',
	},
] as const satisfies readonly { verb: QaResetVerb; file: string }[];

function previewSelects(slug: string, verb: QaResetVerb): string {
	const eventId = eventIdExpr(slug);
	const slugLit = lit(slug);
	if (verb === 'update') {
		// Only rows that still differ from the seed: after the patch the preview is empty, so
		// prod:apply can verify it, and an event already at the seed skips the patch.
		const limits = MEMORIES_LIMIT_PROFILES.extended;
		return [
			...QA_SEED_GUESTS.map(
				(guest) =>
					`select g.id::text from public.guest_invitations g where g.event_id = ${eventId} and g.full_name = ${lit(guest.fullName)} and g.deleted_at is null and (${guestDrift(guest)})`,
			),
			`select g.id::text from public.guest_invitations g where g.event_id = ${eventId} and g.deleted_at is null and g.full_name not in (${seedNames()})`,
			`select a.invitation_id::text from public.invitation_access_controls a where a.invitation_id = (select e.invitation_project_id from public.events e where e.slug = ${slugLit} and e.deleted_at is null) and (a.payment_status is distinct from 'unpaid' or a.public_access is distinct from 'enabled')`,
			`select s.event_id::text from public.event_memory_settings s where s.event_id = ${eventId} and (s.enabled is not true or s.max_event_objects is distinct from ${limits.maxEventObjects} or s.max_event_bytes is distinct from ${limits.maxEventBytes} or s.max_session_files is distinct from ${limits.maxSessionFiles} or s.max_session_videos is distinct from ${limits.maxSessionVideos} or s.max_session_bytes is distinct from ${limits.maxSessionBytes} or s.upload_ends_at < now() + interval '30 days')`,
		].join(' union all ');
	}
	if (verb === 'delete') {
		return [
			`select c.id::text from public.guest_check_ins c where c.event_id = ${eventId}`,
			`select a.id::text from public.guest_invitation_audit a where a.guest_invitation_id in ${guestIdsExpr(slug)}`,
			`select x.id::text from public.guest_engagement_events x where x.event_id = ${eventId}`,
			`select u.id::text from public.event_memory_audit_events u where u.event_id = ${eventId}`,
			`select i.id::text from public.event_memory_items i where i.event_id = ${eventId}`,
			`select n.id::text from public.event_memory_sessions n where n.event_id = ${eventId}`,
		].join(' union all ');
	}
	const names = QA_SEED_GUESTS.map((guest) => `select ${lit(guest.fullName)} as name`).join(
		' union all ',
	);
	return [
		`select s.name from (${names}) s where not exists (select 1 from public.guest_invitations g where g.event_id = ${eventId} and g.full_name = s.name and g.deleted_at is null)`,
		`select g.id::text from public.guest_invitations g where g.event_id = ${eventId} and g.full_name = ${lit(QA_CHECKED_IN_GUEST.fullName)} and g.deleted_at is null and not exists (select 1 from public.guest_check_ins c where c.guest_invitation_id = g.id)`,
		`select e.id::text from public.events e where e.slug = ${slugLit} and e.deleted_at is null and e.status = 'published' and not exists (select 1 from public.event_memory_settings s where s.event_id = e.id)`,
	].join(' union all ');
}

const PATCH_META: Record<
	QaResetVerb,
	{ suffix: string; purpose: string; max: number; rollback: string }
> = {
	update: {
		suffix: '1_update',
		purpose:
			'Return the prueba-celebra QA event guests, access control and memory space to their seed values (step 1 of 3)',
		max: 50,
		rollback:
			'QA event only, no client data: restore the listed guest_invitations, invitation_access_controls and event_memory_settings rows of event slug prueba-celebra from the pre-apply backup, or re-run the patch set to reach the seed state again',
	},
	delete: {
		suffix: '2_delete',
		purpose:
			'Clear door check-ins, guest (RSVP) audit, engagement events and memory rows of the prueba-celebra QA event (step 2 of 3)',
		max: 5000,
		rollback:
			'QA event only, no client data: the cleared rows are test traffic; restore them from the pre-apply backup if needed, otherwise nothing to restore (the seed insert patch rebuilds the seed check-in)',
	},
	insert: {
		suffix: '3_insert',
		purpose:
			'Create the missing prueba-celebra QA seed guests, the seed door check-in and the memory space (step 3 of 3)',
		max: 8,
		rollback:
			'Delete the QA seed guests (full_name starting with "QA ") of event slug prueba-celebra and its event_memory_settings row; they carry no client data',
	},
};

export function renderProductionPatch(
	verb: QaResetVerb,
	slug: string = PRUEBA_CELEBRA.slug,
): string {
	assertQaResetSlug(slug);
	const meta = PATCH_META[verb];
	const plan = buildResetPlan({ slug, target: 'production', mode: 'apply' });
	const statements = plan.statements.filter((statement) => statement.verb === verb);
	const tables = [...new Set(statements.map((statement) => statement.table))].join(', ');
	const scriptId = `20261207_prueba_celebra_qa_reset_${meta.suffix}`;
	return [
		`-- @script-id: ${scriptId}`,
		`-- @purpose: ${meta.purpose}`,
		'-- @env: production',
		'-- @ticket: T1837 QA invitation prueba-celebra; run only through pnpm qa:prueba-celebra:reset -- --target production',
		`-- @tables: ${tables}`,
		`-- @operation: ${verb}`,
		`-- @expected-rows-min: ${verb === 'insert' ? 0 : 1}`,
		`-- @expected-rows-max: ${meta.max}`,
		'-- @requires-backup: true',
		`-- @dry-run-query: ${previewSelects(slug, verb)}`,
		`-- @rollback: ${meta.rollback}`,
		'',
		'begin;',
		'',
		statements.map((statement) => statement.sql).join('\n\n'),
		'',
		'commit;',
		'',
	].join('\n');
}
