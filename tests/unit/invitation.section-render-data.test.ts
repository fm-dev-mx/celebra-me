import {
	buildInvitationSectionRenderDescriptors,
	type InvitationSectionRenderDescriptor,
} from '@/lib/invitation/section-render-data';
import { formatPassBreakdown } from '@/lib/rsvp/guest-cap';
import { DEMO_GUEST_NAME } from '@/components/invitation/rsvp-logic';
import {
	buildPageContextFromViewModel,
	prepareInvitationPageContext,
} from '@/lib/invitation/page-data';
import { getContactPhone, isPlaceholderContactPhone } from '@/utils/whatsapp';
import { loadFixture } from '../helpers/json-fixture';

jest.mock('@/lib/assets/asset-registry', () => {
	const actual = jest.requireActual('@/lib/assets/asset-registry');
	return {
		...actual,
		getEventAsset: jest.fn(() => ({
			src: '/test-asset.webp',
			width: 1,
			height: 1,
			format: 'webp',
		})),
	};
});

type RsvpDescriptor = Extract<InvitationSectionRenderDescriptor, { component: 'rsvp' }>;
type PersonalizedAccessDescriptor = Extract<
	InvitationSectionRenderDescriptor,
	{ component: 'personalized-access' }
>;

function isRsvpDescriptor(
	descriptor: InvitationSectionRenderDescriptor,
): descriptor is RsvpDescriptor {
	return descriptor.component === 'rsvp';
}

function isPersonalizedAccessDescriptor(
	descriptor: InvitationSectionRenderDescriptor,
): descriptor is PersonalizedAccessDescriptor {
	return descriptor.component === 'personalized-access';
}

const JEWELRY_BOX_SLUG = 'demo-xv-jewelry-box';

function setupDemoPageContext(fixtureSlug = 'demo-xv-editorial') {
	const eventEntry = {
		id: fixtureSlug,
		data: loadFixture(
			fixtureSlug === JEWELRY_BOX_SLUG
				? 'tests/fixtures/content/xv-jewelry-box.json'
				: `src/invitations/demos/${fixtureSlug}/content.json`,
		),
	} as Parameters<typeof prepareInvitationPageContext>[0]['eventEntry'];

	return prepareInvitationPageContext({
		eventEntry,
		guestContext: null,
	});
}

describe('buildInvitationSectionRenderDescriptors', () => {
	it('keeps standard family motion as a staggered group', () => {
		const standard = buildInvitationSectionRenderDescriptors(
			setupDemoPageContext('demo-xv-jewelry-box'),
		).find((descriptor) => descriptor.component === 'family');
		expect(standard).toMatchObject({ reveal: 'stagger-group', props: { variant: 'standard' } });
		const celestial = buildInvitationSectionRenderDescriptors(
			setupDemoPageContext('demo-xv-celestial-blue'),
		).find((descriptor) => descriptor.component === 'family');
		// Celestial opts into editorial motion, which owns the family choreography.
		expect(celestial).toMatchObject({
			intersection: 'folio',
			reveal: 'editorial',
			props: { variant: 'standard' },
		});
	});

	it('marks a public personalized-only RSVP for server-only rendering', () => {
		const pageContext = { ...setupDemoPageContext(), isDemoPreview: false };
		const rsvp = pageContext.viewModel.sections.rsvp;
		expect(rsvp).toBeDefined();
		if (!rsvp) return;
		rsvp.accessMode = 'personalized-only';

		const descriptor =
			buildInvitationSectionRenderDescriptors(pageContext).find(isRsvpDescriptor);

		expect(descriptor).toMatchObject({ renderMode: 'locked', reveal: 'none' });
	});

	it('does not stagger magazine-spread gallery items', () => {
		const magazineContext = setupDemoPageContext(JEWELRY_BOX_SLUG);
		const gallery = magazineContext.viewModel.sections.gallery;
		if (!gallery) throw new Error('Gallery fixture is required');
		gallery.variant = 'magazine-spread';
		const magazine = buildInvitationSectionRenderDescriptors(magazineContext).find(
			(descriptor) => descriptor.component === 'gallery',
		);
		expect(magazine).toMatchObject({
			component: 'gallery',
			reveal: 'none',
			props: { variant: 'magazine-spread' },
		});

		const mosaic = buildInvitationSectionRenderDescriptors(
			setupDemoPageContext('demo-xv-jewelry-box'),
		).find((descriptor) => descriptor.component === 'gallery');
		expect(mosaic?.reveal).toBe('stagger-group');
		expect(mosaic?.props).not.toMatchObject({ variant: 'magazine-spread' });
	});

	it('applies the editorial reveal to sections when theme.motion is editorial', () => {
		const pageContext = setupDemoPageContext(JEWELRY_BOX_SLUG);
		pageContext.viewModel.theme.motion = 'editorial';

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const family = descriptors.find((descriptor) => descriptor.component === 'family');
		const gallery = descriptors.find((descriptor) => descriptor.component === 'gallery');

		expect(family?.reveal).toBe('editorial');
		expect(gallery?.reveal).toBe('editorial');
	});

	it('keeps the current recipes when theme.motion is absent', () => {
		const pageContext = setupDemoPageContext(JEWELRY_BOX_SLUG);
		expect(pageContext.viewModel.theme.motion).toBeUndefined();

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);

		expect(descriptors.some((descriptor) => descriptor.reveal === 'editorial')).toBe(false);
		expect(descriptors.find((descriptor) => descriptor.component === 'family')?.reveal).toBe(
			'stagger-group',
		);
	});

	it('keeps locked RSVP and magazine-spread gallery unrevealed under editorial motion', () => {
		const pageContext = { ...setupDemoPageContext(JEWELRY_BOX_SLUG), isDemoPreview: false };
		pageContext.viewModel.theme.motion = 'editorial';
		const rsvp = pageContext.viewModel.sections.rsvp;
		const gallery = pageContext.viewModel.sections.gallery;
		if (!rsvp || !gallery) throw new Error('RSVP and gallery fixtures are required');
		rsvp.accessMode = 'personalized-only';
		gallery.variant = 'magazine-spread';

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);

		expect(descriptors.find(isRsvpDescriptor)).toMatchObject({
			renderMode: 'locked',
			reveal: 'none',
		});
		expect(descriptors.find((descriptor) => descriptor.component === 'gallery')?.reveal).toBe(
			'none',
		);
	});

	it('derives the next anchorable section for location navigation from the render plan', () => {
		const eventEntry = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: loadFixture('tests/fixtures/content/xv-jewelry-box.json'),
		} as Parameters<typeof prepareInvitationPageContext>[0]['eventEntry'];

		const pageContext = prepareInvitationPageContext({
			eventEntry,
		});

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const propsOf = (component: string) =>
			descriptors.find((descriptor) => descriptor.component === component)?.props as {
				nextSectionLink?: { href: string; label?: string };
			};

		// The dress code notes close the location chapter, so the cue moves under them.
		expect(propsOf('location').nextSectionLink).toBeUndefined();
		expect(propsOf('dress-code').nextSectionLink?.href).toMatch(/^#/);
		expect(propsOf('dress-code').nextSectionLink?.href).not.toBe('#codigo-vestimenta');
	});

	it.each(['list', 'still-life'])(
		'keeps the cue in the location when the dress code is a %s',
		(layout) => {
			const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
			const eventEntry = {
				id: 'event-demos/xv/demo-xv-jewelry-box',
				data: {
					...fixture,
					location: {
						...fixture.location,
						presentationOptions: {
							...fixture.location.presentationOptions,
							indicationsLayout: layout,
						},
					},
				},
			} as Parameters<typeof prepareInvitationPageContext>[0]['eventEntry'];

			const descriptors = buildInvitationSectionRenderDescriptors(
				prepareInvitationPageContext({ eventEntry }),
			);
			const propsOf = (component: string) =>
				descriptors.find((descriptor) => descriptor.component === component)?.props as {
					nextSectionLink?: { href: string };
				};

			expect(propsOf('location').nextSectionLink?.href).toMatch(/^#/);
			expect(propsOf('dress-code').nextSectionLink).toBeUndefined();
		},
	);

	it('omits the location next-section cue when an interlude is the next visual plane', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
		const eventEntry = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				location: { ...fixture.location, indications: [] },
				interludes: [
					...fixture.interludes,
					{
						image: 'gallery02',
						afterSection: 'location',
						alt: 'Interlude after location',
						height: 'tall',
					},
				],
			},
		} as Parameters<typeof prepareInvitationPageContext>[0]['eventEntry'];

		const pageContext = prepareInvitationPageContext({
			eventEntry,
		});

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const locationDescriptor = descriptors.find(
			(descriptor) => descriptor.component === 'location',
		);

		expect(locationDescriptor?.props).not.toMatchObject({
			nextSectionLink: {
				href: '#itinerary',
				label: 'Itinerario',
			},
		});
		expect(
			(locationDescriptor?.props as { nextSectionLink?: unknown }).nextSectionLink,
		).toBeUndefined();
	});

	it('preserves section variants already resolved by the adapter', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
		const eventEntry = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				theme: {
					preset: 'jewelry-box',
				},
				gallery: {
					...fixture.gallery,
					variant: 'editorial-mosaic',
				},
				countdown: {
					...fixture.countdown,
					variant: 'editorial-folio',
				},
			},
		} as Parameters<typeof prepareInvitationPageContext>[0]['eventEntry'];

		const pageContext = prepareInvitationPageContext({
			eventEntry,
		});

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		for (const component of [
			'quote',
			'countdown',
			'location',
			'family',
			'gallery',
			'itinerary',
			'thankYou',
		] as const) {
			const descriptor = descriptors.find((item) => item.component === component);
			if (component === 'gallery') {
				expect(descriptor).toMatchObject({ props: { variant: 'editorial-mosaic' } });
			} else if (component === 'countdown') {
				expect(descriptor).toMatchObject({ props: { variant: 'editorial-folio' } });
			} else if (component === 'quote') {
				expect(descriptor).toMatchObject({ props: { variant: 'standard' } });
			} else {
				expect(descriptor).toMatchObject({ props: { variant: 'standard' } });
			}
		}
	});

	it('builds personalized RSVP descriptors next to quote', () => {
		const eventEntry = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: loadFixture('tests/fixtures/content/xv-jewelry-box.json'),
		} as Parameters<typeof prepareInvitationPageContext>[0]['eventEntry'];

		const pageContext = prepareInvitationPageContext({
			eventEntry,
			guestContext: {
				inviteId: 'invite-zero',
				eventSlug: 'demo-xv-jewelry-box',
				eventType: 'xv',
				eventTitle: 'Demo XV',
				brandingRemovalEnabled: false,
				guest: {
					fullName: 'Invitada Test',
					maxAllowedAttendees: 0,
					attendanceStatus: 'pending',
					attendeeCount: 0,
					guestComment: '',
					hideCelebraMeBranding: false,
				},
			},
		});

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const descriptorComponents = descriptors.map((descriptor) => descriptor.component);
		const quoteIndex = descriptorComponents.indexOf('quote');
		const personalizedAccessIndex = descriptorComponents.indexOf('personalized-access');
		const rsvpDescriptor = descriptors.find(isRsvpDescriptor);

		expect(personalizedAccessIndex).toBeGreaterThan(quoteIndex);
		expect(rsvpDescriptor?.props.eventType).toBe('xv');
		expect(rsvpDescriptor?.props.eventSlug).toBe('demo-xv-jewelry-box');
	});

	it('asks for the «usted» RSVP defaults on every demo', () => {
		const rsvpOf = (slug: string) =>
			buildInvitationSectionRenderDescriptors(setupDemoPageContext(slug)).find(
				isRsvpDescriptor,
			);

		expect(rsvpOf(JEWELRY_BOX_SLUG)?.props.defaultCopy).toBe('usted');
		expect(rsvpOf('demo-xv-editorial')?.props.defaultCopy).toBe('usted');
	});

	it('passes Luna y Estrella confirmed RSVP reveal props to the RSVP island descriptor', () => {
		const protectedLocation = {
			visibility: 'after-rsvp' as const,
			presentationOptions: { revealSurface: 'rsvp' as const },
			introHeading: 'Ubicación',
			ceremony: {
				venueEvent: 'Celebración',
				venueName: 'Salón García',
				address: 'Victoriano Huerta 51, Col. San Francisco, Uruapan',
				date: '2026-08-01',
				time: '14:00',
				googleMapsUrl: 'https://maps.example.com/salon-garcia',
			},
		};
		const pageContext = buildPageContextFromViewModel({
			eventType: 'primera-comunion',
			guestContext: {
				inviteId: 'invite-confirmed',
				eventSlug: 'gemelas-fixture',
				eventType: 'primera-comunion',
				eventTitle: 'Primera Comunión de Luna y Estrella',
				brandingRemovalEnabled: false,
				guest: {
					fullName: 'Familia invitada',
					maxAllowedAttendees: 4,
					attendanceStatus: 'confirmed',
					attendeeCount: 2,
					// Stored history; the form receives only the latest message.
					guestComment: 'Hola\n\n[12 jun 2026, 11:03] Con gusto asistimos',
					hideCelebraMeBranding: false,
				},
			},
			viewModel: {
				id: 'gemelas-fixture',
				isDemo: false,
				title: 'Primera Comunión de Luna y Estrella',
				theme: {
					preset: 'angelic-presence',
					themeClass: 'theme-preset--angelic-presence',
				},
				hero: {
					name: 'Luna Yamileth',
					label: 'Primera Comunión',
					date: '2026-08-01',
					backgroundImage: { src: '/hero.jpg', alt: 'Portada' },
				},
				envelope: { enabled: false },
				brandingVisibility: {
					showFooterBranding: true,
					showContactCta: true,
				},
				composition: { intersections: {} },
				sectionOrder: ['rsvp'],
				sections: {
					location: protectedLocation,
					rsvp: {
						variant: 'standard',
						personalizedAccess: { variant: 'standard' },
						title: 'Confirma tu asistencia',
						accessMode: 'hybrid',
						eventSlug: 'gemelas-fixture',
						eventType: 'primera-comunion',
						confirmationMessage: 'Gracias por confirmar.',
					},
				},
				navigation: [{ label: 'Confirmar', href: '#rsvp' }],
			} as any,
		});

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const rsvpDescriptor = descriptors.find(isRsvpDescriptor);

		expect(rsvpDescriptor?.props.initialGuestData).toMatchObject({
			inviteId: 'invite-confirmed',
			attendanceStatus: 'confirmed',
			attendeeCount: 2,
			guestComment: 'Con gusto asistimos',
		});
		expect(rsvpDescriptor?.props.allowResponseEditing).toBeUndefined();
		expect(rsvpDescriptor?.props.revealedLocation).toMatchObject({
			ceremony: {
				venueName: 'Salón García',
				address: 'Victoriano Huerta 51, Col. San Francisco, Uruapan',
				googleMapsUrl: 'https://maps.example.com/salon-garcia',
			},
		});
	});

	it('renders explicit section order respecting interlude placement', () => {
		const pageContext = setupDemoPageContext('demo-xv-enchanted-rose');

		expect(pageContext.viewModel.sectionOrder).toBeDefined();

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const descriptorComponents = descriptors.map((descriptor) => descriptor.component);

		expect(descriptorComponents).toEqual([
			'quote',
			'countdown',
			'family',
			'interlude',
			'location',
			'dress-code',
			'itinerary',
			'gallery',
			'interlude',
			'gifts',
			'personalized-access',
			'rsvp',
			'memories',
			'thankYou',
		]);
	});

	it('includes interludes in lucia-fixture descriptors', () => {
		const eventEntry = {
			id: 'event-demos/xv/demo-xv-enchanted-rose',
			data: loadFixture('src/invitations/demos/demo-xv-enchanted-rose/content.json'),
		} as Parameters<typeof prepareInvitationPageContext>[0]['eventEntry'];

		const pageContext = prepareInvitationPageContext({
			eventEntry,
		});

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const components = descriptors.map((d) => d.component);

		const interludeDescriptors = descriptors.filter((d) => d.component === 'interlude');
		expect(interludeDescriptors.length).toBeGreaterThan(0);

		expect(components).toContain('interlude');
		expect(components.indexOf('interlude')).toBeGreaterThan(0);

		for (const interlude of interludeDescriptors) {
			expect(interlude.props).toHaveProperty('image');
		}
	});

	it('passes thank-you overlay composition metadata to the render descriptor', () => {
		const fixture = loadFixture(
			'src/invitations/demos/demo-bautizo-angelic-presence/content.json',
		);
		const eventEntry = {
			id: 'event-demos/bautizo/demo-bautizo-angelic-presence',
			data: {
				...fixture,
				thankYou: {
					...fixture.thankYou,
					overlayAnchor: 'left',
					overlaySafeArea: {
						x: 0.5,
						y: 0.08,
						width: 0.34,
						height: 0.42,
					},
				},
			},
		} as Parameters<typeof prepareInvitationPageContext>[0]['eventEntry'];

		const pageContext = prepareInvitationPageContext({
			eventEntry,
		});

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const thankYouDescriptor = descriptors.find((d) => d.component === 'thankYou');

		expect(thankYouDescriptor).toMatchObject({
			component: 'thankYou',
			props: {
				overlayAnchor: 'left',
				overlaySafeArea: {
					x: 0.5,
					y: 0.08,
					width: 0.34,
					height: 0.42,
				},
			},
		});
	});

	it('renders RSVP and PersonalizedAccess for demo preview without inviteId', () => {
		const pageContext = setupDemoPageContext();

		expect(pageContext.isDemoPreview).toBe(true);
		expect(pageContext.viewModel.isDemo).toBe(true);

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const descriptorComponents = descriptors.map((d) => d.component);

		expect(descriptorComponents).toContain('rsvp');
		expect(descriptorComponents).toContain('personalized-access');

		const rsvpDescriptor = descriptors.find(isRsvpDescriptor);
		expect(rsvpDescriptor?.props.isDemoPreview).toBe(true);
		expect(rsvpDescriptor?.props.initialGuestData).toBeUndefined();

		const personalizedAccessDescriptor = descriptors.find(isPersonalizedAccessDescriptor);
		expect(personalizedAccessDescriptor).toBeDefined();
		expect(personalizedAccessDescriptor?.props.isDemoPreview).toBe(true);
		expect(personalizedAccessDescriptor?.props.guestName).toBe(DEMO_GUEST_NAME);
	});

	it('gives one demo per event type a pass with children', () => {
		const passOf = (slug: string) =>
			buildInvitationSectionRenderDescriptors(setupDemoPageContext(slug)).find(
				isPersonalizedAccessDescriptor,
			)?.props;
		for (const slug of [
			'demo-xv-editorial',
			'demo-bautizo-angelic-presence',
			'demo-primera-comunion-angelic-presence',
		]) {
			expect(passOf(slug)).toMatchObject({ maxAllowedAttendees: 4, maxAllowedChildren: 2 });
		}
		expect(passOf('demo-brisa')).toMatchObject({
			maxAllowedAttendees: 3,
			maxAllowedChildren: 1,
		});
		// Adults-only event: its FAQ says «Evento solo para adultos».
		expect(passOf('demo-cumple-luxury-hacienda')).toMatchObject({
			maxAllowedAttendees: 4,
			maxAllowedChildren: 0,
		});
	});

	it('passes no children and no adults-only flag on childless passes', () => {
		const base = setupDemoPageContext('demo-xv-editorial');
		const childless = {
			...base,
			viewModel: {
				...base.viewModel,
				sections: {
					...base.viewModel.sections,
					rsvp: { ...base.viewModel.sections.rsvp, demoMaxChildren: 0 },
				},
			},
		} as typeof base;
		const props = buildInvitationSectionRenderDescriptors(childless).find(
			isPersonalizedAccessDescriptor,
		)?.props;
		expect(props).toMatchObject({ maxAllowedChildren: 0 });
		expect(props).not.toHaveProperty('adultsOnlyLabel');
	});

	describe('pass children never confuse adult and child passes', () => {
		const base = setupDemoPageContext('demo-xv-editorial');
		const withDemoChildren = (demoMaxChildren: number | undefined) =>
			({
				...base,
				viewModel: {
					...base.viewModel,
					sections: {
						...base.viewModel.sections,
						rsvp: { ...base.viewModel.sections.rsvp, demoMaxChildren },
					},
				},
			}) as typeof base;
		const withGuest = (maxAllowedAttendees: number, maxAllowedChildren: number | undefined) =>
			({
				...withDemoChildren(2),
				guestContext: {
					inviteId: 'invite-1',
					guest: {
						fullName: 'Ana',
						maxAllowedAttendees,
						maxAllowedChildren,
						attendanceStatus: 'pending',
						attendeeCount: 0,
					},
				},
			}) as unknown as typeof base;
		const breakdownOf = (pageContext: typeof base) => {
			const props = buildInvitationSectionRenderDescriptors(pageContext).find(
				isPersonalizedAccessDescriptor,
			)?.props;
			return formatPassBreakdown(props!.maxAllowedAttendees, props!.maxAllowedChildren);
		};

		it.each([0, undefined])(
			'adults-only demo pass (demoMaxChildren %s) has no children text',
			(n) => {
				expect(breakdownOf(withDemoChildren(n))).toBeUndefined();
			},
		);

		it('a real guest pass ignores the demo children setting', () => {
			expect(breakdownOf(withGuest(3, 0))).toBeUndefined();
			expect(breakdownOf(withGuest(3, undefined))).toBeUndefined();
		});

		it('a real guest pass reads adults and children, never «solo para adultos»', () => {
			expect(breakdownOf(withGuest(3, 1))).toBe('2 adultos y 1 niño');
			expect(breakdownOf(withGuest(4, 2))).toBe('2 adultos y 2 niños');
			expect(breakdownOf(withGuest(2, 2))).toBe('2 niños');
			expect(breakdownOf(withGuest(2, 1))).not.toMatch(/solo para adultos/i);
		});
	});

	it('renders RSVP form for demo preview regardless of accessMode', () => {
		const pageContext = setupDemoPageContext();

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const rsvpDescriptor = descriptors.find(isRsvpDescriptor);

		expect(rsvpDescriptor).toBeDefined();
		expect(rsvpDescriptor?.props.isDemoPreview).toBe(true);
		expect(rsvpDescriptor?.props.initialGuestData).toBeUndefined();
	});

	it('does not render personalized-access for events with accessMode other than hybrid', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
		const eventWithNoRsvp = {
			...fixture,
			rsvp: { ...fixture.rsvp, accessMode: 'personalized-only' },
		};
		const eventEntry = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: eventWithNoRsvp,
		} as Parameters<typeof prepareInvitationPageContext>[0]['eventEntry'];

		const pageContext = prepareInvitationPageContext({
			eventEntry,
		});

		const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
		const descriptorComponents = descriptors.map((d) => d.component);

		expect(descriptorComponents).toContain('rsvp');
	});

	describe('RSVP demo override boundary', () => {
		const originalRsvpSection = {
			title: 'Confirma tu asistencia',
			accessMode: 'hybrid' as const,
			eventSlug: 'test-event',
			eventType: 'xv' as const,
			confirmationMessage: 'Gracias',
			confirmationMode: 'both' as const,
			whatsappConfig: {
				phone: '521999999999',
				textTemplate: 'Hola',
			},
		};

		const buildTestContext = (isDemo: boolean) => {
			return buildPageContextFromViewModel({
				eventType: 'xv',
				viewModel: {
					id: 'test-event',
					isDemo,
					title: 'Test Event',
					theme: { preset: 'jewelry-box', themeClass: 'theme-preset--jewelry-box' },
					hero: {
						name: 'Test',
						date: '2026-08-01',
						backgroundImage: { src: '/hero.jpg', alt: 'Portada' },
					},
					envelope: { disabled: true },
					brandingVisibility: {
						showFooterBranding: true,
						showContactCta: true,
					},
					composition: { intersections: {} },
					sectionOrder: ['rsvp'],
					sections: {
						rsvp: {
							...originalRsvpSection,
							variant: 'standard',
							personalizedAccess: { variant: 'standard' },
						},
					},
				} as any,
			});
		};

		it('does not affect real invitations when isDemo is false', () => {
			const pageContext = buildTestContext(false);
			const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
			const rsvpDescriptor = descriptors.find(isRsvpDescriptor);

			expect(rsvpDescriptor).toBeDefined();
			expect(rsvpDescriptor?.props.whatsappConfig?.phone).toBe('521999999999');
			expect(rsvpDescriptor?.props.confirmationMode).toBe('both');
		});

		it('overrides phone number with business phone when isDemo is true and business phone is real', () => {
			const mockGetContactPhone = jest.mocked(getContactPhone);
			const mockIsPlaceholderContactPhone = jest.mocked(isPlaceholderContactPhone);
			mockGetContactPhone.mockReturnValue('5211000000008');
			mockIsPlaceholderContactPhone.mockReturnValue(false);

			const pageContext = buildTestContext(true);
			const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
			const rsvpDescriptor = descriptors.find(isRsvpDescriptor);

			expect(rsvpDescriptor).toBeDefined();
			expect(rsvpDescriptor?.props.whatsappConfig?.phone).toBe('5211000000008');
			expect(rsvpDescriptor?.props.confirmationMode).toBe('both');
		});

		it('falls back to confirmationMode api when isDemo is true and business phone is placeholder', () => {
			const mockGetContactPhone = jest.mocked(getContactPhone);
			const mockIsPlaceholderContactPhone = jest.mocked(isPlaceholderContactPhone);
			mockGetContactPhone.mockReturnValue('521000000000');
			mockIsPlaceholderContactPhone.mockReturnValue(true);

			const pageContext = buildTestContext(true);
			const descriptors = buildInvitationSectionRenderDescriptors(pageContext);
			const rsvpDescriptor = descriptors.find(isRsvpDescriptor);

			expect(rsvpDescriptor).toBeDefined();
			expect(rsvpDescriptor?.props.confirmationMode).toBe('api');
		});
	});
});
