import { deriveStartsAtUtc } from '@/lib/time/event-time';
import { getInvitationDefinition } from '../../scripts/provision/invitations/registry.ts';
import { buildManagedPublishedContent } from '../helpers/managed-payload';

type Venue = { type: string; venueName: string; date: string; time: string };
type Content = {
	eventTiming: { localDateTime: string; timeZone: string; startsAtUtc: string };
	location: { venues: Venue[]; indications: Array<{ text: string }> };
	rsvp: {
		accessMode: string;
		confirmationMode: string;
		subcopy: string;
		calendar: { startsAt: string };
		personalizedAccess: { variant: string; presentationOptions?: { checkInQr?: boolean } };
	};
};

function publishedContent(): Content {
	return buildManagedPublishedContent('nancy-y-jacobo') as unknown as Content;
}

describe('Boda Nancy y Jacobo managed content regression', () => {
	it('registers the managed jewelry-box definition', () => {
		expect(getInvitationDefinition('nancy-y-jacobo')).toMatchObject({
			slug: 'nancy-y-jacobo',
			eventType: 'boda',
			themeId: 'jewelry-box-wedding',
			visualProfileId: 'nancy-y-jacobo',
			hostLoginAlias: 'nancy_osuna',
			deliveryScope: 'content-and-assets',
		});
	});

	it('keeps the Mazatlan wall clock and canonical UTC instant aligned', () => {
		const { eventTiming, rsvp } = publishedContent();
		expect(eventTiming).toEqual({
			localDateTime: '2027-03-13T17:00',
			timeZone: 'America/Mazatlan',
			startsAtUtc: '2027-03-14T00:00:00.000Z',
		});
		expect(deriveStartsAtUtc(eventTiming.localDateTime, eventTiming.timeZone)).toBe(
			eventTiming.startsAtUtc,
		);
		expect(rsvp.calendar.startsAt).toBe(eventTiming.startsAtUtc);
	});

	it('pins both venues with their dates and times', () => {
		const { location } = publishedContent();
		expect(location.venues).toEqual([
			expect.objectContaining({
				type: 'ceremony',
				venueName: 'Parroquia Santo Niño de la Salud',
				date: '2027-03-13',
				time: '17:00',
			}),
			expect.objectContaining({
				type: 'reception',
				venueName: 'El Encanto – Jardín de Eventos',
				date: '2027-03-13',
				time: '20:00',
			}),
		]);
	});

	it('keeps the adults-only note', () => {
		const { location } = publishedContent();
		expect(location.indications.map((item) => item.text)).toContain(
			'Celebración reservada para adultos.',
		);
		expect(JSON.stringify(location)).toContain('Celebración reservada para adultos');
	});

	it('pins the RSVP settings and the formal pass with its check-in QR', () => {
		const { rsvp } = publishedContent();
		expect(rsvp).toMatchObject({
			accessMode: 'personalized-only',
			confirmationMode: 'api',
			personalizedAccess: {
				variant: 'formal-pass',
				presentationOptions: { checkInQr: true },
			},
		});
		expect(rsvp.subcopy).toContain('13 de febrero de 2027');
	});
});
