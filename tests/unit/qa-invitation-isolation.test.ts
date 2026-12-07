import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { selectFeaturedShowroomItems } from '@/data/demo-showroom.data';
import { QA_INVITATIONS } from '@/lib/invitation/qa-invitations';
import { buildRobotsPolicy } from '@/lib/seo/robots-policy';
import { isSitemapPageIncluded, listFeaturedDemoRouteSlugs } from '@/lib/seo/demo-sitemap-pages';
import { classifyTrackingRoute } from '@/lib/tracking/route-policy';

// The literal lives only in this test: it is the expectation the single source must satisfy.
const QA_SLUG = 'prueba-celebra';
const QA_PATHS = [`/xv/${QA_SLUG}`, `/${QA_SLUG}`];

describe('QA invitation isolation', () => {
	it('registers the QA invitation in the single source', () => {
		expect(QA_INVITATIONS.map((entry) => entry.slug)).toContain(QA_SLUG);
	});

	it('keeps the QA definition slug in the single source', () => {
		const source = readFileSync(
			join(process.cwd(), 'src/invitations/clients', QA_SLUG, 'invitation.ts'),
			'utf8',
		);
		const slug = /^\tslug: '([^']+)',$/m.exec(source)?.[1];
		expect(slug).toBe(QA_SLUG);
		expect(QA_INVITATIONS.map((entry) => entry.slug)).toContain(slug);
	});

	it('disallows QA paths for every robots policy entry that allows crawling', () => {
		const crawlable = buildRobotsPolicy().filter((entry) => entry.allow);
		expect(crawlable.length).toBeGreaterThan(0);
		for (const entry of crawlable) {
			const disallow = ([] as string[]).concat(entry.disallow ?? []);
			for (const path of QA_PATHS) expect(disallow).toContain(path);
		}
	});

	it('keeps QA pages out of the sitemap filter', () => {
		for (const path of QA_PATHS) {
			expect(isSitemapPageIncluded(`https://www.celebra-me.com${path}`)).toBe(false);
			expect(isSitemapPageIncluded(`https://www.celebra-me.com${path}/`)).toBe(false);
		}
		expect(isSitemapPageIncluded('https://www.celebra-me.com/xv/otra-invitacion')).toBe(true);
	});

	it('keeps QA slugs out of the featured demo sitemap pages', () => {
		const dir = join(__dirname, '..', '..', 'src', 'invitations', 'demos');
		expect(listFeaturedDemoRouteSlugs(dir)).not.toContain(QA_SLUG);
	});

	it('filters QA entries out of showroom and landing listings', () => {
		const item = (slug: string) =>
			({
				slug,
				eventType: 'xv',
				visibility: 'featured',
				reviewStatus: 'approved',
				sortOrder: 1,
			}) as never;
		const slugs = selectFeaturedShowroomItems([item(QA_SLUG), item('demo-xv-serenata')]).map(
			(entry) => entry.slug,
		);
		expect(slugs).toEqual(['demo-xv-serenata']);
	});

	it.each([
		`/xv/${QA_SLUG}`,
		`/xv/${QA_SLUG}/`,
		`/${QA_SLUG}`,
		`/xv/${QA_SLUG}?invite=abc`,
		`/${QA_SLUG}?invite=abc`,
		`/xv/${QA_SLUG}/i/abc123`,
	])('classifies %s as qa_invitation with all tracking off', (path) => {
		expect(classifyTrackingRoute(path)).toMatchObject({
			routeClass: 'qa_invitation',
			internalAllowed: false,
			gaAllowed: false,
			metaAllowed: false,
		});
	});

	it('keeps client invitation pages noindex', () => {
		const source = readFileSync(
			join(__dirname, '..', '..', 'src', 'pages', '[eventType]', '[slug].astro'),
			'utf8',
		);
		expect(source).toContain("'X-Robots-Tag', robotsPolicy");
		expect(source).toMatch(/isClientInvitation\s*\?\s*CLIENT_INVITATION_ROBOTS/);
	});
});
