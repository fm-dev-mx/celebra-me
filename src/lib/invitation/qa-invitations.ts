/**
 * Single source of truth for QA invitations: permanent invitations that exist in every environment
 * so the owner and agents can exercise every feature without touching client invitations.
 *
 * Every isolation rule (robots, sitemap, demo and landing listings, tracking, commercial metrics)
 * reads this list. Never repeat a QA slug in another file; import from here instead.
 */

export interface QaInvitation {
	readonly eventType: string;
	readonly slug: string;
}

export const QA_INVITATIONS: readonly QaInvitation[] = [
	{ eventType: 'xv', slug: 'prueba-celebra' },
];

/** The one QA invitation the seed, reset and canary E2E operate on. */
export const PRUEBA_CELEBRA: QaInvitation = QA_INVITATIONS[0]!;

const QA_SLUGS: ReadonlySet<string> = new Set(QA_INVITATIONS.map((entry) => entry.slug));

export function isQaInvitationSlug(slug: string | null | undefined): boolean {
	return typeof slug === 'string' && QA_SLUGS.has(slug.trim().toLowerCase());
}

/** Public paths of each QA invitation: the canonical `/{eventType}/{slug}` and the short `/{slug}`. */
export function qaInvitationPaths(): readonly string[] {
	return QA_INVITATIONS.flatMap(({ eventType, slug }) => [`/${eventType}/${slug}`, `/${slug}`]);
}

/** True when a pathname (with or without trailing slash) belongs to a QA invitation page or its subpaths. */
export function isQaInvitationPath(pathname: string): boolean {
	const normalized = pathname.replace(/\/+$/, '') || '/';
	return qaInvitationPaths().some(
		(path) => normalized === path || normalized.startsWith(`${path}/`),
	);
}
