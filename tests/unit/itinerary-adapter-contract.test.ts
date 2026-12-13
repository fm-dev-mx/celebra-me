import { adaptEvent } from '@/lib/adapters/event';
import { contentDocumentFromEntry, type EventContentEntry } from '@/lib/content/events';
import { eventContentSchema } from '@/lib/schemas/content/base-event.schema';

const baseItinerary = {
	variant: 'standard',
	title: 'Programa',
	items: [
		{
			time: '10:00',
			label: 'Inicio',
			iconName: 'HeartSeal' as const,
		},
	],
};

function eventWith(overrides: Record<string, unknown>) {
	return {
		id: 'events/itinerary-contract',
		data: {
			eventType: 'xv',
			title: 'Itinerario',
			theme: { preset: 'luxury-hacienda' },
			sectionOrder: ['itinerary', 'rsvp'],
			composition: { intersections: {} },
			hero: {
				name: 'Celebrante',
				date: '2027-11-20T19:00:00Z',
				backgroundImage: { type: 'external', src: '/images/test-bg.jpg' },
				variant: 'standard',
			},
			itinerary: baseItinerary,
			rsvp: { variant: 'standard', personalizedAccess: { variant: 'standard' } },
			...overrides,
		},
	} as EventContentEntry;
}

describe('itinerary canonical variant contract', () => {
	it('preserves the optional Spanish clock format through validation and adaptation', () => {
		const input = eventWith({ itinerary: { ...baseItinerary, timeFormat: '12h-es' } });
		expect(eventContentSchema.safeParse(input.data).success).toBe(true);
		expect(adaptEvent(contentDocumentFromEntry(input)).sections.itinerary?.timeFormat).toBe(
			'12h-es',
		);
	});

	it('keeps the 12h clock default and accepts the Spanish clock on list variants', () => {
		const input = eventWith({
			itinerary: { ...baseItinerary, variant: 'editorial-ledger', timeFormat: '12h-es' },
		});
		expect(eventContentSchema.safeParse(input.data).success).toBe(true);
		const plain = adaptEvent(contentDocumentFromEntry(eventWith({})));
		expect(plain.sections.itinerary?.timeFormat).toBeUndefined();
	});

	it('rejects a clock option on variants that cannot render it', () => {
		const input = eventWith({
			itinerary: { ...baseItinerary, variant: 'stacked-cards', timeFormat: '12h-es' },
		});
		expect(eventContentSchema.safeParse(input.data).success).toBe(false);
	});

	it('preserves an explicit canonical standard variant through the adapter', () => {
		const viewModel = adaptEvent(contentDocumentFromEntry(eventWith({})));
		expect(viewModel.sections.itinerary?.variant).toBe('standard');
	});

	it('preserves an explicit non-default variant through the adapter', () => {
		const viewModel = adaptEvent(
			contentDocumentFromEntry(
				eventWith({ itinerary: { ...baseItinerary, variant: 'editorial-program' } }),
			),
		);
		expect(viewModel.sections.itinerary?.variant).toBe('editorial-program');
	});

	it('rejects the removed presentation behavior alias', () => {
		const result = eventContentSchema.safeParse(
			eventWith({ itinerary: { ...baseItinerary, presentation: { behavior: 'standard' } } })
				.data,
		);
		expect(result.success).toBe(false);
	});

	it('rejects theme-named sectionStyles instead of treating them as itinerary authority', () => {
		const result = eventContentSchema.safeParse(
			eventWith({ sectionStyles: { itinerary: { variant: 'celestial-blue' } } }).data,
		);
		expect(result.success).toBe(false);
	});
});
