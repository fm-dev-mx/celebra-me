import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_INVITATIONS } from '@/invitations/demos';
import { adaptEvent } from '@/lib/adapters/event';
import { getEventAsset } from '@/lib/assets/asset-registry';
import { getDemoConversion } from '@/lib/invitation/demo-conversion';
import { resolveDemoEntrySelection } from '@/lib/invitation/demo-entries';
import {
	applyDemoEntry,
	DEMO_ENTRY_CATALOG,
	type DemoEntryId,
} from '@/lib/invitation/demo-entry-catalog';
import { getDemoSampleNames } from '@/lib/invitation/demo-routes';
import { eventContentSchema } from '@/lib/schemas/content/base-event.schema';
import type { InvitationContentDocument } from '@/lib/content/events';

const DEMOS_DIR = join(process.cwd(), 'src/invitations/demos');
const visibleDemos = DEMO_INVITATIONS.filter(({ showroom }) => showroom.visibility !== 'hidden');
const isPublished = (path: string) => existsSync(join(process.cwd(), 'public', path));
const search = (query = '') => new URLSearchParams(query);
const readContent = (slug: string) =>
	eventContentSchema.parse(
		JSON.parse(readFileSync(join(DEMOS_DIR, slug, 'content.json'), 'utf8')),
	);
const documentOf = (slug: string, eventType: string) =>
	({
		id: `demos/${slug}`,
		slug,
		eventType,
		content: readContent(slug),
	}) as unknown as InvitationContentDocument;
const combinations = visibleDemos.flatMap(({ slug, eventType, entries = [] }) =>
	entries.map((entry) => ({ slug, eventType, entry })),
);

const EXPECTED: Record<string, DemoEntryId[]> = {
	'demo-xv-celestial-blue': ['carta', 'estuche', 'revista'],
	'demo-xv-editorial': ['revista', 'estuche', 'pista'],
	'demo-xv-enchanted-rose': ['carta', 'estuche', 'revista'],
	'demo-xv-joyero': ['estuche', 'carta', 'revista', 'pista'],
	'demo-xv-serenata': ['carta', 'estuche', 'revista'],
	'demo-xv-western': ['carta', 'estuche', 'revista'],
	'demo-boda-anil': ['hilo', 'carta', 'velo'],
	'demo-brisa': ['velo', 'carta', 'hilo'],
	'demo-cumple-luxury-hacienda': ['carta', 'pista', 'revista'],
	'demo-bautizo-angelic-presence': ['puerta', 'velo', 'revista'],
	'demo-primera-comunion-angelic-presence': ['carta', 'velo', 'revista'],
	'demo-graduacion-siguiente-capitulo': ['carta', 'pista', 'revista'],
};

describe('demo openings', () => {
	it('offers the agreed openings in every visible demo and none in a hidden one', () => {
		expect(
			Object.fromEntries(DEMO_INVITATIONS.map(({ slug, entries }) => [slug, entries])),
		).toEqual({ ...EXPECTED, 'demo-xv-lantern-garden': undefined });
	});

	it.each(visibleDemos.map(({ slug, entries }) => ({ slug, entries })))(
		'$slug starts with the opening it already had',
		({ slug, entries }) => {
			const { envelope } = readContent(slug);
			const own = envelope?.disabled ? undefined : envelope?.revealVariant;
			expect(DEMO_ENTRY_CATALOG[entries![0]].revealVariant).toBe(own);
			expect(new Set(entries).size).toBe(entries!.length);
		},
	);

	it.each(combinations)('$slug shows $entry still and moving', ({ slug, entry }) => {
		expect(existsSync(join(DEMOS_DIR, slug, 'entries', `${entry}.webp`))).toBe(true);
		expect(isPublished(`/videos/${slug}/preview-${entry}.mp4`)).toBe(true);
	});

	it.each(combinations.filter(({ slug }) => getDemoSampleNames(slug)))(
		'$slug shows $entry without the sample name',
		({ slug, entry }) => {
			expect(existsSync(join(DEMOS_DIR, slug, 'entries', `${entry}-unnamed.webp`))).toBe(
				true,
			);
			const { options } = resolveDemoEntrySelection(slug, search())!;
			const clip = options.find(({ id }) => id === entry)!.unnamedClip;
			// Every page of the magazine of Rosa names her: that clip has no part to show.
			if (slug === 'demo-xv-enchanted-rose' && entry === 'revista') {
				expect(clip).toBeUndefined();
			} else expect(clip![1]).toBeGreaterThan(clip![0]);
		},
	);

	it.each(combinations)(
		'$slug has the pictures and films of $entry',
		({ slug, eventType, entry }) => {
			const { borrowed } = resolveDemoEntrySelection(slug, search(`entrada=${entry}`))!;
			const document = documentOf(slug, eventType);
			const { envelope } = adaptEvent(
				borrowed ? applyDemoEntry(document, borrowed) : document,
			);
			const film = envelope.enabled ? envelope.data?.openingVideo : undefined;
			const cuts = film ? [film, film.wide!] : [];
			for (const { webm, mp4, poster, lastFrame } of cuts) {
				for (const file of [webm, mp4, poster]) expect(isPublished(file!)).toBe(true);
				if (entry === 'carta') expect(isPublished(lastFrame!)).toBe(true);
			}
			if (entry === 'estuche') {
				for (const key of [
					'jewelCaseScene',
					'jewelCaseLid',
					'jewelCaseLidInside',
				] as const) {
					expect(getEventAsset(slug, key)).toBeDefined();
				}
			}
		},
	);

	it.each(visibleDemos.map(({ slug }) => slug))('%s opens with the entry asked for', (slug) => {
		const [original, ...others] = EXPECTED[slug];
		for (const entry of others) {
			const selection = resolveDemoEntrySelection(slug, search(`entrada=${entry}`))!;
			expect(selection.current).toMatchObject({ id: entry, isOriginal: false });
			expect(selection.borrowed?.id).toBe(entry);
			expect(selection.options.map(({ id }) => id)).toEqual(EXPECTED[slug]);
		}
		for (const query of ['', 'entrada=', 'entrada=xyz', `entrada=${original}`]) {
			const selection = resolveDemoEntrySelection(slug, search(query))!;
			expect(selection.current.id).toBe(original);
			expect(selection.borrowed).toBeUndefined();
		}
	});

	it('shows the original when the opening belongs to another demo', () => {
		const selection = resolveDemoEntrySelection('demo-xv-serenata', search('entrada=hilo'))!;
		expect(selection.current.id).toBe('carta');
		expect(selection.borrowed).toBeUndefined();
	});

	it('shows the original on an address shared with an opening no longer offered', () => {
		for (const retired of ['rosas', 'cuento', 'foto', 'directo']) {
			const selection = resolveDemoEntrySelection(
				'demo-xv-joyero',
				search(`entrada=${retired}`),
			)!;
			expect(selection.current.id).toBe('estuche');
			expect(selection.borrowed).toBeUndefined();
		}
	});

	it('ignores the parameter outside the demos that declare openings', () => {
		for (const slug of ['valeria-hernandez', 'prueba-celebra', 'demo-xv-lantern-garden']) {
			expect(resolveDemoEntrySelection(slug, search('entrada=estuche'))).toBeUndefined();
		}
	});

	it('links each option closed, on the short address and with the rest of the query', () => {
		const { options } = resolveDemoEntrySelection(
			'demo-xv-serenata',
			search('entrada=revista&skipEnvelope=true&utm_source=ig'),
		)!;
		expect(options.map(({ href }) => href)).toEqual([
			'/serenata?utm_source=ig',
			'/serenata?utm_source=ig&entrada=estuche',
			'/serenata?utm_source=ig&entrada=revista',
		]);
	});

	it.each(combinations)('$slug keeps its invitation behind $entry', (combination) => {
		const { slug, eventType, entry } = combination;
		const document = documentOf(slug, eventType);
		const original = adaptEvent(document);
		const { borrowed } = resolveDemoEntrySelection(slug, search(`entrada=${entry}`))!;
		const tried = adaptEvent(borrowed ? applyDemoEntry(document, borrowed) : document);

		const invitationOf = ({ envelope: _envelope, music, ...rest }: typeof original) => ({
			...rest,
			// The music starts with the opening, so its cue follows it.
			music: music && { ...music, revealMode: undefined },
		});
		expect(invitationOf(tried)).toEqual(invitationOf(original));

		const envelope = tried.envelope.enabled ? tried.envelope.data : undefined;
		expect(envelope?.revealVariant).toBe(DEMO_ENTRY_CATALOG[entry].revealVariant);
		if (borrowed) {
			expect(envelope?.backdropImage).toBeFalsy();
			expect(Boolean(envelope?.openingVideo)).toBe(Boolean(DEMO_ENTRY_CATALOG[entry].film));
			expect(Boolean(envelope?.jewelCase)).toBe(entry === 'estuche');
			expect(envelope?.veil).toBeUndefined();
		}
	});

	it('leaves the document it receives untouched', () => {
		const document = documentOf('demo-xv-joyero', 'xv');
		const before = structuredClone(document);
		applyDemoEntry(document, { id: 'pista' });
		expect(document).toEqual(before);
	});

	it('gives each demo its own case, and lends the wine roses to one more', () => {
		const own = readContent('demo-xv-joyero').envelope!;
		expect(DEMO_ENTRY_CATALOG.estuche.envelope?.jewelCase).toEqual(own.jewelCase);
		const roses = readContent('demo-xv-enchanted-rose').envelope!;
		const { borrowed } = resolveDemoEntrySelection('demo-xv-joyero', search('entrada=carta'))!;
		expect(borrowed?.envelope?.openingVideo).toEqual(roses.openingVideo);
	});

	it.each(visibleDemos.map(({ slug }) => slug))(
		'%s names the chosen opening in the WhatsApp message, and only then',
		(slug) => {
			const textOf = (name?: string) =>
				Object.values(getDemoConversion(slug, name)!.quoteLinks).map((href) =>
					new URL(href).searchParams.get('text'),
				);
			for (const text of textOf('Portada de revista')) {
				expect(text).toContain('Portada de revista');
			}
			for (const text of textOf()) expect(text).not.toMatch(/entrada «/);
		},
	);
});

describe('demo openings tracking', () => {
	const read = (name: string) =>
		readFileSync(join(process.cwd(), 'src/components/invitation', name), 'utf8');

	it('counts who opens the panel and which opening they choose', () => {
		const trigger = read('DemoEntryTrigger.astro');
		expect(trigger).toContain('data-track-cta="demo_entry_open"');
		expect(trigger).toContain('data-track-event="cta_clicked"');
		const panel = read('DemoEntryPanel.astro');
		expect(panel).toContain('data-track-cta="demo_entry_choose"');
		expect(panel).toContain('data-track-destination={option.id}');
		expect(panel).toContain('data-track-label={option.name}');
	});
});
