/** Target invitation identity and owner resolution for the invitation import engine. */
import { runPsql, sqlLiteral } from '../db/db-workflow-lib.ts';
import { parsePsqlJsonArray } from './invitation-import-psql.ts';

export const UUID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface TargetInvitationIdentity {
	existingInvitation: Record<string, unknown> | null;
	ownerUserId: string;
	isNewInvitation: boolean;
}

/** Resolves ownership from the selected target before any plan or write is constructed. */
export function resolveTargetInvitationIdentity(input: {
	slug: string;
	explicitOwnerId?: string;
	/** Planned/reused dedicated host owner for new invitation creates. */
	plannedHostOwnerId?: string;
	activeInvitations: Array<Record<string, unknown>>;
	archivedInvitations: Array<Record<string, unknown>>;
	ownerExists: (ownerUserId: string) => boolean;
	/** When true, skip auth.users existence check (dry-run create of a not-yet-created host). */
	allowMissingOwnerDuringDryRunCreate?: boolean;
}): TargetInvitationIdentity {
	if (input.activeInvitations.length > 1)
		throw new Error(`Target contains multiple active invitations for slug "${input.slug}".`);
	if (input.activeInvitations.length === 0 && input.archivedInvitations.length > 0)
		throw new Error(`Target invitation "${input.slug}" is archived and cannot be updated.`);
	const existingInvitation = input.activeInvitations[0] ?? null;
	const ownerUserId = existingInvitation
		? String(existingInvitation.created_by ?? '')
		: (input.explicitOwnerId ?? input.plannedHostOwnerId ?? '');
	if (existingInvitation && existingInvitation.kind !== 'client')
		throw new Error(`Target invitation "${input.slug}" is not a client invitation.`);
	if (!ownerUserId || !UUID_PATTERN.test(ownerUserId))
		throw new Error(
			existingInvitation
				? `Target invitation "${input.slug}" has a missing or invalid owner.`
				: 'Creating a new hosted invitation requires a dedicated host owner plan or --owner-user-id <UUID>.',
		);
	if (existingInvitation && input.explicitOwnerId && input.explicitOwnerId !== ownerUserId)
		throw new Error(
			`--owner-user-id does not match the existing target owner for "${input.slug}".`,
		);
	const ownerExists = input.ownerExists(ownerUserId);
	if (!ownerExists && !(input.allowMissingOwnerDuringDryRunCreate && !existingInvitation)) {
		throw new Error(
			`Target owner UUID "${ownerUserId}" does not exist in target auth.users table.`,
		);
	}
	return { existingInvitation, ownerUserId, isNewInvitation: !existingInvitation };
}

export function loadTargetInvitationRows(
	slug: string,
	targetDbUrl: string,
	options?: {
		managedIdentityId?: string;
		previousSlugs?: readonly string[];
		rekeyFrom?: string;
	},
): Array<Record<string, unknown>> {
	const slugCandidates = [
		slug,
		...(options?.rekeyFrom ? [options.rekeyFrom] : []),
		...(options?.previousSlugs ?? []),
	].filter((value, index, all) => value && all.indexOf(value) === index);
	const slugList = slugCandidates.map((value) => sqlLiteral(value)).join(', ');
	const identityClause = options?.managedIdentityId
		? ` or i.managed_identity_id = ${sqlLiteral(options.managedIdentityId)}::uuid or p.managed_identity_id = ${sqlLiteral(options.managedIdentityId)}::uuid`
		: '';
	return parsePsqlJsonArray(
		runPsql(
			`select json_agg(t) from (select distinct i.id, i.slug, i.title, i.event_type, i.status, i.theme_id, i.kind, i.client_name, i.client_email, i.client_whatsapp, i.photos_received, i.created_by, i.archived_at, i.managed_identity_id, p.definition_slug, p.managed_identity_id as provenance_managed_identity_id from public.invitations i left join public.managed_invitation_release_provenance p on p.invitation_id = i.id where i.slug in (${slugList}) or p.definition_slug in (${slugList})${identityClause} order by i.archived_at nulls first, i.id) t;`,
			targetDbUrl,
			{ tuplesOnly: true, throwOnError: false },
		).stdout,
	);
}

/**
 * Production never accepts a free-form --rekey-from. A rename is implied only when the package
 * lists the old slug in previousSlugs, the active row on that slug already carries the SAME
 * managedIdentityId, and the new slug is free. Anything else falls through to REKEY_REQUIRED.
 */
export function deriveProductionRekeyFrom(input: {
	slug: string;
	managedIdentityId: string;
	previousSlugs: readonly string[];
	activeRows: ReadonlyArray<Record<string, unknown>>;
}): string | undefined {
	if (input.activeRows.some((row) => String(row.slug) === input.slug)) return undefined;
	for (const previousSlug of input.previousSlugs) {
		const hit = input.activeRows.find((row) => String(row.slug) === previousSlug);
		if (hit && String(hit.managed_identity_id ?? '') === input.managedIdentityId) {
			return previousSlug;
		}
	}
	return undefined;
}

export function rowToManagedIdentity(row: Record<string, unknown> | null | undefined): {
	id: string;
	slug: string;
	managedIdentityId: string | null;
} | null {
	if (!row?.id) return null;
	return {
		id: String(row.id),
		slug: String(row.slug ?? ''),
		managedIdentityId: row.managed_identity_id ? String(row.managed_identity_id) : null,
	};
}

export function resolveTargetIdentity(
	slug: string,
	explicitOwnerId: string | undefined,
	targetDbUrl: string,
	options?: {
		invitationRows?: Array<Record<string, unknown>>;
		plannedHostOwnerId?: string;
		allowMissingOwnerDuringDryRunCreate?: boolean;
	},
): TargetInvitationIdentity {
	const rows = options?.invitationRows ?? loadTargetInvitationRows(slug, targetDbUrl);
	return resolveTargetInvitationIdentity({
		slug,
		explicitOwnerId,
		plannedHostOwnerId: options?.plannedHostOwnerId,
		activeInvitations: rows.filter((row) => row.archived_at === null),
		archivedInvitations: rows.filter((row) => row.archived_at !== null),
		allowMissingOwnerDuringDryRunCreate: options?.allowMissingOwnerDuringDryRunCreate,
		ownerExists: (ownerUserId) =>
			Boolean(
				runPsql(
					`select id from auth.users where id = ${sqlLiteral(ownerUserId)};`,
					targetDbUrl,
					{ tuplesOnly: true, throwOnError: false },
				).stdout.trim(),
			),
	});
}
