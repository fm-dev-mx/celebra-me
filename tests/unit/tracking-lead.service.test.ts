jest.mock('@/lib/tracking/lead.repository', () => ({
	upsertLead: jest.fn(),
	findLeadByCode: jest.fn(),
	resolveLeadReferralAttribution: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/lib/tracking/repository', () => ({
	insertTrackingEvent: jest.fn(),
	findVisitorSessionMetaAttribution: jest.fn(),
}));

import { createLeadCode } from '@/lib/tracking/lead-code';
import { createLeadFromTrackingEvent } from '@/lib/tracking/lead.service';
import {
	findLeadByCode,
	resolveLeadReferralAttribution,
	upsertLead,
} from '@/lib/tracking/lead.repository';
import { findVisitorSessionMetaAttribution, insertTrackingEvent } from '@/lib/tracking/repository';

const mockUpsertLead = upsertLead as jest.MockedFunction<typeof upsertLead>;
const mockFindLeadByCode = findLeadByCode as jest.MockedFunction<typeof findLeadByCode>;
const mockInsertTrackingEvent = insertTrackingEvent as jest.MockedFunction<
	typeof insertTrackingEvent
>;
const mockFindVisitorSessionMetaAttribution =
	findVisitorSessionMetaAttribution as jest.MockedFunction<
		typeof findVisitorSessionMetaAttribution
	>;

beforeEach(() => {
	jest.clearAllMocks();
	mockUpsertLead.mockResolvedValue({
		id: 'lead-id',
		leadCode: 'CM-ABC123',
		status: 'new',
		sessionId: 'session-id',
	});
	mockFindLeadByCode.mockResolvedValue(null);
	mockInsertTrackingEvent.mockResolvedValue({
		id: 'lead-created-event-id',
		eventName: 'lead_created',
	});
	mockFindVisitorSessionMetaAttribution.mockResolvedValue(null);
});

describe('createLeadCode', () => {
	it('creates a short human-friendly Celebra-me lead code', () => {
		expect(createLeadCode(() => 0)).toBe('CM-222222');
		expect(createLeadCode(() => 0.99999)).toMatch(/^CM-[A-Z0-9]{6}$/);
	});
});

describe('createLeadFromTrackingEvent', () => {
	it('creates a whatsapp-channel lead and fires lead_created once for new codes', async () => {
		const result = await createLeadFromTrackingEvent({
			leadCode: 'CM-WHATSAPP',
			sessionId: '22222222-2222-4222-8222-222222222222',
			sourceEventId: '33333333-3333-4333-8333-333333333333',
			channel: 'whatsapp',
			visitorId: 'visitor_44444444-4444-4444-8444-444444444444',
			utmSource: 'facebook',
			utmMedium: 'paid',
			utmCampaign: 'whatsapp_campaign',
		});

		expect(result).toEqual({
			id: 'lead-id',
			leadCode: 'CM-ABC123',
			status: 'new',
			sessionId: 'session-id',
		});

		expect(mockUpsertLead).toHaveBeenCalledWith(
			expect.objectContaining({
				leadCode: 'CM-WHATSAPP',
				channel: 'whatsapp',
				status: 'new',
				sessionId: '22222222-2222-4222-8222-222222222222',
			}),
		);

		expect(mockInsertTrackingEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				eventName: 'lead_created',
				visitorId: 'visitor_44444444-4444-4444-8444-444444444444',
				sessionId: '22222222-2222-4222-8222-222222222222',
				eventProperties: expect.objectContaining({
					lead_code: 'CM-ABC123',
					lead_channel: 'whatsapp',
				}),
			}),
		);
	});

	it('saves who recommended a new lead', async () => {
		const attribution = {
			referredByCustomerId: 'customer-ana',
			referralCodeUsed: 'ANA24',
			referrerExternalId: 'external-ana',
		};
		jest.mocked(resolveLeadReferralAttribution).mockResolvedValueOnce(attribution);
		await createLeadFromTrackingEvent({
			leadCode: 'CM-AB12CD',
			sessionId: '22222222-2222-4222-8222-222222222222',
			sourceEventId: '33333333-3333-4333-8333-333333333333',
			channel: 'whatsapp',
			visitorId: 'visitor_44444444-4444-4444-8444-444444444444',
			referralCode: 'ANA24',
		});

		expect(resolveLeadReferralAttribution).toHaveBeenCalledWith(
			expect.objectContaining({ referralCode: 'ANA24' }),
		);
		expect(mockUpsertLead).toHaveBeenCalledWith(
			expect.objectContaining({ leadCode: 'CM-AB12CD', ...attribution }),
		);
	});

	it('does not create a lead or emit lead_created for duplicate lead_code', async () => {
		// Simulate an existing lead for this code
		mockFindLeadByCode.mockResolvedValue({
			id: 'existing-lead-id',
			leadCode: 'CM-DUPLICATE',
			status: 'new',
			sessionId: '88888888-8888-4888-8888-888888888888',
		});

		const result = await createLeadFromTrackingEvent({
			leadCode: 'CM-DUPLICATE',
			sessionId: '88888888-8888-4888-8888-888888888888',
			sourceEventId: '99999999-9999-4999-8999-999999999999',
			channel: 'whatsapp',
			visitorId: 'visitor_duplicate_user',
		});

		// Must return the existing lead, not a new one
		expect(result).toEqual({
			id: 'existing-lead-id',
			leadCode: 'CM-DUPLICATE',
			status: 'new',
			sessionId: '88888888-8888-4888-8888-888888888888',
		});

		// Must NOT call upsert (already exists)
		expect(mockUpsertLead).not.toHaveBeenCalled();

		// Must NOT emit lead_created event
		expect(mockInsertTrackingEvent).not.toHaveBeenCalled();
	});

	it('creates a replacement lead when a code belongs to another session', async () => {
		mockFindLeadByCode.mockResolvedValue({
			id: 'existing-lead-id',
			leadCode: 'CM-CROSS01',
			status: 'new',
			sessionId: '88888888-8888-4888-8888-888888888888',
		});
		mockUpsertLead.mockResolvedValue({
			id: 'replacement-lead-id',
			leadCode: 'CM-NEW123',
			status: 'new',
			sessionId: '77777777-7777-4777-8777-777777777777',
		});

		const result = await createLeadFromTrackingEvent({
			leadCode: 'CM-CROSS01',
			sessionId: '77777777-7777-4777-8777-777777777777',
			sourceEventId: '99999999-9999-4999-8999-999999999999',
			channel: 'whatsapp',
			visitorId: 'visitor-cross-session',
		});

		expect(result).toMatchObject({
			id: 'replacement-lead-id',
			leadCode: 'CM-NEW123',
			sessionId: '77777777-7777-4777-8777-777777777777',
		});
		expect(mockUpsertLead).toHaveBeenCalledWith(
			expect.objectContaining({
				leadCode: expect.not.stringMatching(/^CM-CROSS01$/),
				sessionId: '77777777-7777-4777-8777-777777777777',
			}),
		);
	});

	describe('marketing consent', () => {
		const sessionId = '22222222-2222-4222-8222-222222222222';
		const lead = {
			leadCode: 'CM-CONSENT',
			sessionId,
			sourceEventId: '33333333-3333-4333-8333-333333333333',
			channel: 'whatsapp' as const,
			visitorId: 'visitor_consent',
		};

		it.each([
			['accepted', true, true],
			['rejected', false, false],
			['missing', undefined, false],
			['not a boolean', 'true' as unknown as boolean, false],
		])(
			'stores a %s answer on a new lead and on a replacement',
			async (_case, consentMarketing, expected) => {
				await createLeadFromTrackingEvent({ ...lead, consentMarketing });
				mockFindLeadByCode.mockResolvedValue({
					id: 'other-session-lead',
					leadCode: lead.leadCode,
					status: 'new',
					sessionId: '88888888-8888-4888-8888-888888888888',
				});
				await createLeadFromTrackingEvent({ ...lead, consentMarketing });

				expect(mockUpsertLead.mock.calls.map(([input]) => input.consentMarketing)).toEqual([
					expected,
					expected,
				]);
			},
		);

		it('keeps the stored answer on a second tap in the same session', async () => {
			mockFindLeadByCode.mockResolvedValue({
				id: 'lead-id',
				leadCode: lead.leadCode,
				status: 'new',
				sessionId,
			});

			await createLeadFromTrackingEvent({ ...lead, consentMarketing: true });

			expect(mockUpsertLead).not.toHaveBeenCalled();
		});
	});

	it('uses the new lead status for early-intent leads', async () => {
		mockUpsertLead.mockResolvedValue({
			id: 'lead-id-2',
			leadCode: 'CM-EARLYINTENT',
			status: 'new',
			sessionId: '55555555-5555-4555-8555-555555555555',
		});

		const result = await createLeadFromTrackingEvent({
			leadCode: 'CM-EARLYINTENT',
			sessionId: '55555555-5555-4555-8555-555555555555',
			sourceEventId: '66666666-6666-4666-8666-666666666666',
			channel: 'whatsapp',
			visitorId: 'visitor_77777777-7777-4777-8777-777777777777',
		});

		expect(result.status).toBe('new');
		expect(mockUpsertLead).toHaveBeenCalledWith(expect.objectContaining({ status: 'new' }));
	});

	it('copies session Meta attribution into WhatsApp leads when the tracking payload omits it', async () => {
		mockFindVisitorSessionMetaAttribution.mockResolvedValue({
			fbp: 'fb.1.1710000000000.9876543210',
			fbc: 'fb.1.1710000000000.Click-987',
			fbclid: 'Click-987',
		});

		await createLeadFromTrackingEvent({
			leadCode: 'CM-WHFALLB',
			sessionId: '12121212-1212-4212-8212-121212121212',
			sourceEventId: '34343434-3434-4343-8343-343434343434',
			channel: 'whatsapp',
			visitorId: 'visitor_56565656-5656-4565-8565-565656565656',
		});

		expect(mockFindVisitorSessionMetaAttribution).toHaveBeenCalledWith(
			'12121212-1212-4212-8212-121212121212',
		);
		expect(mockUpsertLead).toHaveBeenCalledWith(
			expect.objectContaining({
				metaAttribution: {
					fbp: 'fb.1.1710000000000.9876543210',
					fbc: 'fb.1.1710000000000.Click-987',
					fbclid: 'Click-987',
				},
			}),
		);
	});
});
